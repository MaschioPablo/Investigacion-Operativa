import express from 'express';
import cors from 'cors';
import solver from 'javascript-lp-solver';
import Groq from 'groq-sdk';
import dotenv from 'dotenv';
import {
  solveDijkstra,
  solveKruskal,
  solvePrim,
  solveFordFulkerson,
  solveCPM,
  solvePERT
} from './networkSolver.js';

// Cargar variables de entorno
dotenv.config();

const app = express();
const port = process.env.PORT || 3000;

// Validar que GROQ_API_KEY exista
if (!process.env.GROQ_API_KEY) {
  console.error('❌ ERROR: GROQ_API_KEY no está configurada en .env');
  process.exit(1);
}

// Inicializar Groq de forma segura con variable de entorno
const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

app.use(cors());
app.use(express.json());

/**
 * Endpoint POST /api/optimize
 * Resuelve un problema de Programación Lineal de forma completamente dinámica
 * 
 * Body esperado:
 * {
 *   "optimizeType": "max" | "min",
 *   "variables": [
 *     { "id": "1", "name": "x₁", "coefficient": 3 },
 *     { "id": "2", "name": "x₂", "coefficient": 2 }
 *   ],
 *   "constraints": [
 *     { "id": "1", "variables": { "1": 2, "2": 1 }, "operator": "<=", "rhs": 100 }
 *   ]
 * }
 */
app.post('/api/optimize', async (req, res) => {
  try {
    const { optimizeType, variables, constraints } = req.body;

    // Validación básica
    if (!optimizeType || !variables || !constraints) {
      return res.status(400).json({
        success: false,
        error: 'Campos requeridos: optimizeType, variables, constraints'
      });
    }

    if (variables.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Se requiere al menos una variable'
      });
    }

    // Construir estructura dinámica para javascript-lp-solver
    const model = {
      optimize: 'Z',
      opType: optimizeType, // "max" o "min"
      constraints: {},
      variables: {}
    };

    // Crear objeto de variables con los coeficientes de la función objetivo
    variables.forEach((variable) => {
      model.variables[variable.id] = {
        Z: variable.coefficient
      };
    });

    // Construir restricciones dinámicamente
    constraints.forEach((constraint, index) => {
      const constraintName = `R${index}`;
      
      // Mapear operador a formato de javascript-lp-solver
      let operator = constraint.operator;
      if (operator === '<=') operator = 'max';
      if (operator === '>=') operator = 'min';
      if (operator === '=') operator = 'equal';

      model.constraints[constraintName] = {
        [operator]: constraint.rhs
      };

      // Agregar coeficientes de la restricción a cada variable
      variables.forEach((variable) => {
        if (!model.variables[variable.id]) {
          model.variables[variable.id] = { Z: 0 };
        }
        model.variables[variable.id][constraintName] = constraint.variables[variable.id] || 0;
      });
    });

    // Resolver el problema matemático
    const mathResult = solver.Solve(model);

    if (!mathResult.feasible) {
      return res.status(400).json({
        success: false,
        error: 'El problema no tiene solución factible'
      });
    }

    // Extraer valores de variables y Z
    const solutionData = {
      objectiveValue: mathResult.result !== undefined ? mathResult.result : (mathResult.Z || 0),
      variables: {}
    };

    variables.forEach((variable) => {
      solutionData.variables[variable.id] = mathResult[variable.id] || 0;
    });

    // Convertir resultado del solver a JSON para enviar a Groq
    const mathResultJson = JSON.stringify({
      optimizationType: optimizeType,
      objectiveValue: mathResult.result !== undefined ? mathResult.result : (mathResult.Z || 0),
      variables: solutionData.variables,
      status: 'optimal'
    });

    // Generar explicación con Groq
    let explanation = 'Solución óptima calculada correctamente.';
    try {
      // Prompt del sistema según especificación exacta
      const systemPrompt = `Eres un consultor experto en Investigación Operativa. Analiza este resultado matemático de programación lineal (Z óptimo y variables). Redacta un solo párrafo claro y profesional explicando a la gerencia qué significan estos valores para el negocio. No uses formato Markdown, solo texto plano.`;

      // Enviar el JSON del resultado como user prompt
      const response = await groq.chat.completions.create({
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: mathResultJson }
        ],
        model: 'llama-3.1-8b-instant',
        temperature: 0.3,
        max_tokens: 300
      });

      explanation = response.choices[0]?.message?.content || 'Solución óptima calculada correctamente.';
    } catch (groqError) {
      console.warn('⚠️ Error al generar explicación con Groq:', groqError.message);
      explanation = 'Solución óptima calculada correctamente. (Explicación IA no disponible en este momento)';
    }

    // Retornar respuesta en formato especificado
    res.json({
      success: true,
      data: {
        ...mathResult,
        Z: mathResult.result !== undefined ? mathResult.result : (mathResult.Z || 0)
      },
      explanation: explanation
    });

  } catch (error) {
    console.error('❌ Error al calcular la optimización:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Error interno del servidor'
    });
  }
});

/**
 * Endpoint POST /api/generate-model
 * Genera un modelo de PL a partir de texto natural usando IA (Groq)
 */
app.post('/api/generate-model', async (req, res) => {
  try {
    const { prompt } = req.body;

    if (!prompt || prompt.trim().length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Se requiere un prompt descriptivo'
      });
    }

    const systemMessage = `Eres un experto en investigación operativa. Tu tarea es leer la descripción de un problema y extraer el modelo matemático de programación lineal.

DEBES devolver ÚNICAMENTE un objeto JSON válido (sin explicaciones adicionales, sin código markdown, solo JSON crudo) con esta estructura exacta:
{
  "optimizeType": "max" o "min",
  "variables": [
    { "id": "1", "name": "x₁", "coefficient": numero },
    { "id": "2", "name": "x₂", "coefficient": numero }
  ],
  "constraints": [
    {
      "id": "1",
      "variables": { "1": numero, "2": numero },
      "operator": "<=" | ">=" | "=",
      "rhs": numero
    }
  ]
}

Interpreta:
- "<=" como "no debe exceder"
- ">=" como "debe ser al menos"
- "=" como "debe ser exactamente"`;

    const chatCompletion = await groq.chat.completions.create({
      messages: [
        { role: 'system', content: systemMessage },
        { role: 'user', content: prompt }
      ],
      model: 'llama-3.1-8b-instant',
      temperature: 0,
      response_format: { type: 'json_object' }
    });

    const jsonText = chatCompletion.choices[0]?.message?.content;
    const modelData = JSON.parse(jsonText);

    res.json({
      success: true,
      data: modelData
    });

  } catch (error) {
    console.error('❌ Error al generar modelo con IA:', error);
    res.status(500).json({
      success: false,
      error: 'Error al generar modelo con IA'
    });
  }
});

/**
 * Endpoint POST /api/network-solve
 * Resuelve problemas de optimización de redes
 */
app.post('/api/network-solve', async (req, res) => {
  try {
    const { algorithm, nodes, edges, extraParams } = req.body;

    if (!algorithm || !nodes || !edges) {
      return res.status(400).json({
        success: false,
        error: 'Campos requeridos: algorithm, nodes, edges'
      });
    }

    let result;
    switch (algorithm) {
      case 'prim':
        result = solvePrim(nodes, edges);
        break;
      case 'kruskal':
        result = solveKruskal(nodes, edges);
        break;
      case 'dijkstra': {
        const source = extraParams?.source;
        const target = extraParams?.target || null;
        if (!source) {
          return res.status(400).json({ success: false, error: 'Dijkstra requiere un nodo origen.' });
        }
        result = solveDijkstra(nodes, edges, source, target);
        break;
      }
      case 'ford-fulkerson': {
        const source = extraParams?.source;
        const sink = extraParams?.sink;
        if (!source || !sink) {
          return res.status(400).json({ success: false, error: 'Flujo Máximo requiere origen (fuente) y destino (sumidero).' });
        }
        result = solveFordFulkerson(nodes, edges, source, sink);
        break;
      }
      case 'cpm':
        result = solveCPM(nodes, edges);
        break;
      case 'pert':
        result = solvePERT(nodes, edges);
        break;
      default:
        return res.status(400).json({ success: false, error: `Algoritmo no soportado: ${algorithm}` });
    }

    if (!result.success) {
      return res.status(400).json({ success: false, error: result.error });
    }

    // Generar explicación con Groq si está disponible
    let explanation = 'Resultados del algoritmo de redes calculados correctamente.';
    try {
      const systemPrompt = `Eres un consultor experto en Investigación Operativa de redes y grafos. Analiza este resultado matemático de un algoritmo de grafos (${algorithm}). Redacta un solo párrafo claro, premium y profesional explicando a la gerencia qué significa este resultado, la ruta óptima o las holguras identificadas para la toma de decisiones empresariales. No uses formato Markdown, solo texto plano.`;
      
      const payloadJson = JSON.stringify({
        algorithm,
        title: result.title,
        details: result.details,
        pathNodes: result.pathNodes,
        pathEdges: result.pathEdges
      });

      const response = await groq.chat.completions.create({
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: payloadJson }
        ],
        model: 'llama-3.1-8b-instant',
        temperature: 0.3,
        max_tokens: 300
      });

      explanation = response.choices[0]?.message?.content || explanation;
    } catch (groqError) {
      console.warn('⚠️ Error al generar explicación de red con Groq:', groqError.message);
    }

    // Devolver resultado
    res.json({
      success: true,
      data: {
        title: result.title,
        details: result.details + `\n\n=== ANÁLISIS DE NEGOCIO (IA) ===\n${explanation}`,
        pathEdges: result.pathEdges || [],
        pathNodes: result.pathNodes || [],
        color: result.color || '#10b981'
      }
    });

  } catch (error) {
    console.error('❌ Error al resolver el algoritmo de redes:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Error interno al procesar el grafo'
    });
  }
});

// Endpoint de salud
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    message: 'Backend de Solver Pro activo',
    timestamp: new Date().toISOString()
  });
});

// Iniciar servidor
app.listen(port, () => {
  console.log(`✅ Servidor ejecutándose en http://localhost:${port}`);
  console.log(`📝 POST /api/optimize - Resolver problemas de PL`);
  console.log(`🤖 POST /api/generate-model - Generar modelo desde texto`);
  console.log(`❤️  GET /api/health - Estado del servidor`);
});
