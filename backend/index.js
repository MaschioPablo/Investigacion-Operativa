import express from 'express';
import cors from 'cors';
import solver from 'javascript-lp-solver';
import Groq from 'groq-sdk';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  solveDijkstra,
  solveKruskal,
  solvePrim,
  solveFordFulkerson,
  solveCPM,
  solvePERT
} from './networkSolver.js';
import { handleReplenishmentOrchestration } from './supplyOrchestrator.js';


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
function getSensitivityReport(model) {
  const baseResult = solver.Solve(model);
  if (!baseResult.feasible) return null;

  const optimizeType = model.opType || 'max';
  const variables = Object.keys(model.variables);
  const constraints = Object.keys(model.constraints);
  
  const Z_base = baseResult.result !== undefined ? baseResult.result : (baseResult.Z || 0);
  
  // Base variable values
  const varValues = {};
  variables.forEach(v => {
    varValues[v] = baseResult[v] || 0;
  });

  const sensitivity = {
    objectiveValue: Z_base,
    variables: [],
    constraints: []
  };

  // 1. Calculate Slack/Surplus and Dual Prices for each constraint
  constraints.forEach(c => {
    const constraintDef = model.constraints[c];
    let operator = '';
    let rhs = 0;
    if (constraintDef.max !== undefined) {
      operator = '<=';
      rhs = constraintDef.max;
    } else if (constraintDef.min !== undefined) {
      operator = '>=';
      rhs = constraintDef.min;
    } else if (constraintDef.equal !== undefined) {
      operator = '=';
      rhs = constraintDef.equal;
    }

    let lhs = 0;
    variables.forEach(v => {
      const coef = model.variables[v][c] || 0;
      lhs += coef * (varValues[v] || 0);
    });

    let slackOrSurplus = 0;
    if (operator === '<=') {
      slackOrSurplus = rhs - lhs;
    } else if (operator === '>=') {
      slackOrSurplus = lhs - rhs;
    } else if (operator === '=') {
      slackOrSurplus = 0;
    }

    if (Math.abs(slackOrSurplus) < 1e-5) slackOrSurplus = 0;

    const delta = 1e-4 * (Math.abs(rhs) || 1);
    const perturbedModel = JSON.parse(JSON.stringify(model));
    if (operator === '<=') perturbedModel.constraints[c].max = rhs + delta;
    else if (operator === '>=') perturbedModel.constraints[c].min = rhs + delta;
    else if (operator === '=') perturbedModel.constraints[c].equal = rhs + delta;

    const perturbedResult = solver.Solve(perturbedModel);
    let dualPrice = 0;
    if (perturbedResult.feasible) {
      const Z_pert = perturbedResult.result !== undefined ? perturbedResult.result : (perturbedResult.Z || 0);
      dualPrice = (Z_pert - Z_base) / delta;
      if (Math.abs(dualPrice) < 1e-3) dualPrice = 0;
    }

    const findRhsLimit = (direction) => {
      let step = 1;
      let lastValid = rhs;
      let currentRhs = rhs;
      
      const maxIterations = 50;
      let iter = 0;
      while (iter < maxIterations) {
        const testRhs = currentRhs + direction * step;
        const testModel = JSON.parse(JSON.stringify(model));
        if (operator === '<=') testModel.constraints[c].max = testRhs;
        else if (operator === '>=') testModel.constraints[c].min = testRhs;
        else if (operator === '=') testModel.constraints[c].equal = testRhs;
        
        const res = solver.Solve(testModel);
        let isValid = false;
        if (res.feasible) {
          const Z_new = res.result !== undefined ? res.result : (res.Z || 0);
          const expectedZ = Z_base + dualPrice * (testRhs - rhs);
          if (Math.abs(Z_new - expectedZ) < 1e-2) {
            isValid = true;
          }
        }
        
        if (isValid) {
          lastValid = testRhs;
          step *= 2;
          if (step > 1e12) return direction > 0 ? Infinity : -Infinity;
        } else {
          let low = direction > 0 ? lastValid : testRhs;
          let high = direction > 0 ? testRhs : lastValid;
          for (let b = 0; b < 20; b++) {
            const mid = (low + high) / 2;
            const midModel = JSON.parse(JSON.stringify(model));
            if (operator === '<=') midModel.constraints[c].max = mid;
            else if (operator === '>=') midModel.constraints[c].min = mid;
            else if (operator === '=') midModel.constraints[c].equal = mid;
            
            const midRes = solver.Solve(midModel);
            let midValid = false;
            if (midRes.feasible) {
              const Z_mid = midRes.result !== undefined ? midRes.result : (midRes.Z || 0);
              const expectedZ = Z_base + dualPrice * (mid - rhs);
              if (Math.abs(Z_mid - expectedZ) < 1e-2) {
                midValid = true;
              }
            }
            if (midValid) {
              if (direction > 0) low = mid;
              else high = mid;
            } else {
              if (direction > 0) high = mid;
              else low = mid;
            }
          }
          return direction > 0 ? low : high;
        }
        iter++;
      }
      return lastValid;
    };

    const rhsMax = findRhsLimit(1);
    const rhsMin = findRhsLimit(-1);
    
    const allowableIncreaseRhs = rhsMax === Infinity ? 'INFINITY' : (rhsMax - rhs);
    const allowableDecreaseRhs = rhsMin === -Infinity ? 'INFINITY' : (rhs - rhsMin);

    sensitivity.constraints.push({
      name: c,
      operator,
      slackOrSurplus,
      dualPrice,
      currentRhs: rhs,
      allowableIncrease: allowableIncreaseRhs,
      allowableDecrease: allowableDecreaseRhs
    });
  });

  // 2. Calculate Reduced Cost and Objective Coefficient Ranges for each variable
  variables.forEach(v => {
    const c_val = model.variables[v].Z || 0;
    const value = varValues[v] || 0;

    let sumDualCoef = 0;
    sensitivity.constraints.forEach(cons => {
      const coef = model.variables[v][cons.name] || 0;
      sumDualCoef += cons.dualPrice * coef;
    });

    let reducedCost = 0;
    if (optimizeType === 'max') {
      reducedCost = sumDualCoef - c_val;
    } else {
      reducedCost = c_val - sumDualCoef;
    }

    if (Math.abs(reducedCost) < 1e-3) reducedCost = 0;
    if (value > 1e-4) reducedCost = 0;

    const findCoefLimit = (direction) => {
      let step = 1;
      let lastValid = c_val;
      let currentCoef = c_val;
      
      const maxIterations = 50;
      let iter = 0;
      while (iter < maxIterations) {
        const testCoef = currentCoef + direction * step;
        const testModel = JSON.parse(JSON.stringify(model));
        testModel.variables[v].Z = testCoef;
        
        const res = solver.Solve(testModel);
        let isValid = false;
        if (res.feasible) {
          let sameSolution = true;
          variables.forEach(varKey => {
            const valNew = res[varKey] || 0;
            const valOld = varValues[varKey] || 0;
            if (Math.abs(valNew - valOld) > 1e-3) {
              sameSolution = false;
            }
          });
          if (sameSolution) {
            isValid = true;
          }
        }
        
        if (isValid) {
          lastValid = testCoef;
          step *= 2;
          if (step > 1e12) return direction > 0 ? Infinity : -Infinity;
        } else {
          let low = direction > 0 ? lastValid : testCoef;
          let high = direction > 0 ? testCoef : lastValid;
          for (let b = 0; b < 20; b++) {
            const mid = (low + high) / 2;
            const midModel = JSON.parse(JSON.stringify(model));
            midModel.variables[v].Z = mid;
            const midRes = solver.Solve(midModel);
            
            let midValid = false;
            if (midRes.feasible) {
              let sameSolution = true;
              variables.forEach(varKey => {
                const valNew = midRes[varKey] || 0;
                const valOld = varValues[varKey] || 0;
                if (Math.abs(valNew - valOld) > 1e-3) {
                  sameSolution = false;
                }
              });
              if (sameSolution) midValid = true;
            }
            if (midValid) {
              if (direction > 0) low = mid;
              else high = mid;
            } else {
              if (direction > 0) high = mid;
              else low = mid;
            }
          }
          return direction > 0 ? low : high;
        }
        iter++;
      }
      return lastValid;
    };

    const coefMax = findCoefLimit(1);
    const coefMin = findCoefLimit(-1);

    const allowableIncreaseCoef = coefMax === Infinity ? 'INFINITY' : (coefMax - c_val);
    const allowableDecreaseCoef = coefMin === -Infinity ? 'INFINITY' : (c_val - coefMin);

    sensitivity.variables.push({
      name: v,
      value,
      reducedCost,
      currentCoef: c_val,
      allowableIncrease: allowableIncreaseCoef,
      allowableDecrease: allowableDecreaseCoef
    });
  });

  return sensitivity;
}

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
      const constraintName = `R${index + 1}`; // R1, R2, etc. (1-indexed matching Row 2, 3, 4)
      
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

    // Calcular reporte de sensibilidad
    const sensitivityReport = getSensitivityReport(model);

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
      const systemPrompt = `Eres un Consultor Senior en Investigación Operativa. El usuario te proporcionará los datos de un modelo de Programación Lineal y su solución óptima. Tu tarea es redactar un informe exhaustivo, profundo y estructurado en formato Markdown, explicando absolutamente todo el desarrollo.
Tu respuesta DEBE contener obligatoriamente estas 4 secciones:

Lógica del Modelado: Explica cómo pensaste y estructuraste el problema. Por qué se eligió maximizar o minimizar y cuál es el objetivo real de negocio.

Definición de Variables y Restricciones: Detalla qué significa exactamente cada variable en el mundo real y explica cada restricción (qué recurso limita y por qué).

Resolución y Solución Óptima: Explica el paso a paso lógico que lleva al resultado. Qué vértices o caminos se evaluaron y por qué el resultado final es el mejor posible.

Análisis de Sensibilidad (Precios Sombra): Esta es la parte más importante. Explica los Precios Sombra (Dual Prices) y las holguras (Slack/Surplus) con un enfoque de negocios. Dale al usuario ejemplos de sus márgenes de maniobra (ej: 'El recurso X se agotó, si consigues una unidad más, tu ganancia aumentará en $Y. El recurso Z tiene holgura, no gastes más dinero en él').`;

      // Enviar el JSON del resultado como user prompt
      const response = await groq.chat.completions.create({
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: mathResultJson }
        ],
        model: 'llama-3.3-70b-versatile',
        temperature: 0.3,
        max_tokens: 1500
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
        Z: mathResult.result !== undefined ? mathResult.result : (mathResult.Z || 0),
        sensitivityReport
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

    const systemMessage = `Eres un motor avanzado de parsing matemático para Investigación Operativa. Tu único objetivo es extraer modelos de Programación Lineal de textos en lenguaje natural y devolver un objeto JSON estricto.

REGLAS MATEMÁTICAS OBLIGATORIAS:
1. DEBES resolver TODAS las operaciones aritméticas (ej. '68 * 500'), fracciones (ej. '1 de 12') o inecuaciones cruzadas (ej. 'se venden 25 de X por cada 60 de Y' -> '60x - 25y >= 0') INTERNAMENTE antes de escribir el JSON.
2. El JSON resultante DEBE contener ÚNICAMENTE números crudos (enteros o decimales flotantes) en los coeficientes y RHS.
3. ESTÁ ESTRICTAMENTE PROHIBIDO incluir strings con operaciones como '68 * 500' en los valores.

REGLA CRÍTICA DE FORMATO JSON:
El objeto JSON de salida debe contener ÚNICAMENTE valores numéricos crudos y finales en las propiedades de valor. No incluyas explicaciones, comentarios ni bloques de código Markdown (\`\`\`json).

ESTRUCTURA JSON EXACTA REQUERIDA (Ejemplo de plantilla con 2 variables y 2 restricciones):
{
  "optimizeType": "max",
  "variables": [
    {
      "id": "1",
      "name": "x1",
      "coefficient": 2000
    },
    {
      "id": "2",
      "name": "x2",
      "coefficient": 2800
    }
  ],
  "constraints": [
    {
      "id": "1",
      "variables": {
        "1": 1,
        "2": 1
      },
      "operator": "<=",
      "rhs": 2000
    },
    {
      "id": "2",
      "variables": {
        "1": 1,
        "2": 1
      },
      "operator": "<=",
      "rhs": 1600
    }
  ]
}`;

    const chatCompletion = await groq.chat.completions.create({
      messages: [
        { role: 'system', content: systemMessage },
        { role: 'user', content: prompt }
      ],
      model: 'llama-3.3-70b-versatile',
      temperature: 0,
      response_format: { type: 'json_object' }
    });

    const jsonText = chatCompletion.choices[0]?.message?.content || '';
    
    // Parseo seguro de JSON
    let modelData;
    try {
      modelData = JSON.parse(jsonText);
    } catch (parseError) {
      console.warn('⚠️ Falló parseo directo de JSON, buscando coincidencia en texto...', parseError.message);
      const match = jsonText.match(/\{[\s\S]*\}/);
      if (match) {
        try {
          modelData = JSON.parse(match[0]);
        } catch (subParseError) {
          throw new Error('No se pudo decodificar el formato JSON devuelto por la IA.');
        }
      } else {
        throw new Error('La IA no devolvió un objeto de modelo válido.');
      }
    }

    res.json({
      success: true,
      data: modelData
    });

  } catch (error) {
    console.error('❌ Error al generar modelo con IA:', error);

    // Intentar recuperar failed_generation si es un error de validación JSON de Groq
    let failedJson = error.failed_generation || 
                     (error.error && error.error.error && error.error.error.failed_generation) ||
                     (error.error && error.error.failed_generation);

    if (failedJson) {
      console.log('🔄 Detectado failed_generation. Intentando reparar fracciones y expresiones matemáticas...');
      try {
        // Reemplazar divisiones/fracciones del tipo 40/60 o 100/60 por números decimales
        let fixedJson = failedJson.replace(/:\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/g, (match, p1, p2) => {
          return ": " + (Number(p1) / Number(p2));
        });

        // Reemplazar multiplicaciones del tipo 68 * 500 por números
        fixedJson = fixedJson.replace(/:\s*(\d+(?:\.\d+)?)\s*\*\s*(\d+(?:\.\d+)?)/g, (match, p1, p2) => {
          return ": " + (Number(p1) * Number(p2));
        });

        const repairedData = JSON.parse(fixedJson);
        console.log('✅ Reparación automática exitosa!');
        return res.json({
          success: true,
          data: repairedData
        });
      } catch (repairError) {
        console.error('⚠️ No se pudo reparar el JSON fallido:', repairError.message);
      }
    }

    let userMessage = 'Error interno al generar el modelo con IA.';
    if (error.message && (error.message.includes('json_validate_failed') || error.message.includes('validation') || error.message.includes('400') || error.message.includes('Failed to generate'))) {
      userMessage = 'La IA intentó incluir una operación matemática o un formato inválido en los valores del JSON. Por favor, reescribe el problema especificando los valores numéricos ya resueltos.';
    } else if (error.message) {
      userMessage = `Error de IA: ${error.message}`;
    }
    res.status(500).json({
      success: false,
      error: userMessage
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
      const systemPrompt = `Eres un consultor experto en Investigación Operativa de redes y grafos.
Analiza este resultado matemático de un algoritmo de grafos (${algorithm}).
Redacta un informe ejecutivo extenso, representativo y muy detallado para la gerencia sobre qué significa este resultado, la ruta/red óptima identificada y las implicaciones para la toma de decisiones empresariales.
Divide tu análisis claramente en las siguientes 3 secciones en formato de texto plano (sin usar formato Markdown ni caracteres como asteriscos para los títulos, solo texto limpio):

1. INTERPRETACIÓN TÉCNICA Y LOGÍSTICA: Explica detalladamente el recorrido, los nodos involucrados, los pasos/aristas del resultado y el costo o flujo final.
2. IMPACTO EN LA OPERACIÓN Y EL NEGOCIO: Describe de qué manera impacta este resultado en la eficiencia empresarial, la reducción de costos logísticos, la gestión de tiempos y la capacidad del sistema.
3. RECOMENDACIÓN ESTRATÉGICA: Aporta sugerencias accionables y de alto nivel gerencial para optimizar la red de distribución o la toma de decisiones del negocio basándote en este análisis.

IMPORTANTE: En el JSON recibido, 'pathEdges' contiene identificadores (IDs) internos de las aristas (los cuales son marcas de tiempo numéricas grandes). NO confundas estos IDs con los costos o pesos de los pasos. Consulta el campo 'details' para conocer los costos reales de cada paso y el costo acumulado total.`;
      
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
        max_tokens: 1000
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

/**
 * Endpoint POST /api/inventory-solve
 * Resuelve el modelo EOQ (Lote Económico de Compra) y genera análisis estratégico con Groq
 */
app.post('/api/inventory-solve', async (req, res) => {
  try {
    const { demand, setupCost, holdingCost, unitCost, leadTime } = req.body;

    // Validación
    if (demand === undefined || setupCost === undefined || holdingCost === undefined) {
      return res.status(400).json({
        success: false,
        error: 'Campos requeridos: demand, setupCost, holdingCost'
      });
    }

    const D = Number(demand);
    const S = Number(setupCost);
    const H = Number(holdingCost);
    const C = Number(unitCost || 0);
    const L = Number(leadTime !== undefined ? leadTime : (req.body.leadTimeDays || 0));

    if (D <= 0 || S <= 0 || H <= 0) {
      return res.status(400).json({
        success: false,
        error: 'La demanda, costo de pedido y costo de mantenimiento deben ser mayores que cero.'
      });
    }

    // Cálculos EOQ
    const opDays = Number(req.body.operatingDays || 365);
    const eoq = Math.sqrt((2 * D * S) / H);
    const annualOrders = D / eoq;
    const timeBetweenOrdersYears = eoq / D;
    const timeBetweenOrdersDays = timeBetweenOrdersYears * opDays;
    
    const averageInventory = eoq / 2;
    const maxInventory = eoq;
    const annualHoldingCost = averageInventory * H;
    const annualSetupCost = (D / eoq) * S;
    const annualProductCost = D * C;
    const totalCost = annualHoldingCost + annualSetupCost + annualProductCost;
    const reorderPoint = (D / opDays) * L;

    const results = {
      eoq,
      averageInventory,
      maxInventory,
      annualOrders,
      timeBetweenOrdersYears,
      timeBetweenOrdersDays,
      annualHoldingCost,
      annualSetupCost,
      annualProductCost,
      totalCost,
      reorderPoint,
      inputs: { demand: D, setupCost: S, holdingCost: H, unitCost: C, leadTime: L, operatingDays: opDays }
    };

    // Generar explicación con Groq
    let explanation = 'Cálculos de EOQ completados correctamente.';
    try {
      const systemPrompt = `Eres un Consultor Senior en Gestión de Operaciones e Inventarios. El usuario te proporcionará los resultados del cálculo del Lote Óptimo (EOQ) y los costos de inventario. Tu tarea es redactar un informe de consultoría exhaustivo y estructurado en formato Markdown, explicando absolutamente todo el desarrollo.
Tu respuesta DEBE contener obligatoriamente estas 4 secciones:

Lógica del Modelado de Inventarios: Explica de manera conceptual por qué el modelo EOQ balancea el costo de realizar pedidos con el costo de mantener inventario y por qué es clave en la optimización logística.

Definición de Variables y Parámetros: Detalla los parámetros ingresados (Demanda, Costo de Compra, Costo de Pedido y Costo de Almacenamiento), explicando su significado en la cadena de suministro del mundo real.

Análisis de Resultados (EOQ): Explica el lote óptimo calculado (${results.eoq.toFixed(2)} unidades), el inventario promedio (${results.averageInventory.toFixed(2)} u), inventario máximo (${results.maxInventory.toFixed(2)} u), cuántos pedidos se deben realizar al año (${results.annualOrders.toFixed(2)}), el tiempo óptimo entre pedidos (${results.timeBetweenOrdersDays.toFixed(1)} días) y el punto de reorden (${results.reorderPoint.toFixed(2)} u). Interpreta estos números como decisiones operativas claras.

Análisis de Sensibilidad y Decisiones: Explica cómo impacta si las condiciones cambian (ej. qué pasa si los costos de almacenamiento suben, o si el proveedor ofrece descuentos por cantidad, o si hay demoras en el lead time). Da recomendaciones para reducir costos y mejorar el flujo de caja.`;

      const payloadJson = JSON.stringify({
        inputs: results.inputs,
        eoq: results.eoq.toFixed(2),
        averageInventory: results.averageInventory.toFixed(2),
        maxInventory: results.maxInventory.toFixed(2),
        annualOrders: results.annualOrders.toFixed(2),
        timeBetweenOrdersDays: results.timeBetweenOrdersDays.toFixed(1),
        annualHoldingCost: results.annualHoldingCost.toFixed(2),
        annualSetupCost: results.annualSetupCost.toFixed(2),
        annualProductCost: results.annualProductCost.toFixed(2),
        totalCost: results.totalCost.toFixed(2),
        reorderPoint: results.reorderPoint.toFixed(2)
      });

      const response = await groq.chat.completions.create({
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: payloadJson }
        ],
        model: 'llama-3.3-70b-versatile',
        temperature: 0.3,
        max_tokens: 1500
      });

      explanation = response.choices[0]?.message?.content || explanation;
    } catch (groqError) {
      console.warn('⚠️ Error al generar explicación de inventarios con Groq:', groqError.message);
      explanation = 'Cálculos de EOQ completados. (Explicación de IA no disponible en este momento)';
    }

    res.json({
      success: true,
      data: results,
      explanation
    });

  } catch (error) {
    console.error('❌ Error al resolver modelo de inventario:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Error interno al procesar el modelo de inventario'
    });
  }
});

/**
 * Endpoint POST /api/inventory-extended-solve
 * Procesa modelos ampliados: EOQ con Descuentos, EPQ, Faltantes Planeados, Probabilístico y Revisión Periódica
 */
app.post('/api/inventory-extended-solve', async (req, res) => {
  try {
    const { modelType, params } = req.body;
    if (!modelType || !params) {
      return res.status(400).json({ success: false, error: 'Se requiere modelType y params' });
    }

    let results = {};
    let systemPrompt = '';

    if (modelType === 'QUANTITY_DISCOUNT') {
      const { demand, setupCost, holdingCostType, holdingCost, holdingCostRate, tiers, operatingDays } = params;
      const D = Number(demand);
      const S = Number(setupCost);
      const opDays = Number(operatingDays || 365);

      if (!tiers || tiers.length === 0) {
        return res.status(400).json({ success: false, error: 'Debe ingresar al menos un rango de descuento.' });
      }

      const evaluatedTiers = (tiers || []).map((tier, idx) => {
        const C = Number(tier.unitPrice);
        const minQ = Number(tier.minQty || 1);
        const maxQ = tier.maxQty === '' || tier.maxQty === undefined || tier.maxQty === null || tier.maxQty === 'Infinity' || tier.maxQty === Infinity ? Infinity : Number(tier.maxQty);

        let H = Number(holdingCost || 0);
        if (holdingCostType === 'PERCENTAGE') {
          const rate = Number(holdingCostRate || 0.20);
          H = rate * C;
        }

        if (H <= 0) H = 0.0001; // prevent division by zero

        const rawEoq = Math.sqrt((2 * D * S) / H);
        
        let isFeasible = false;
        let actualQ = rawEoq;
        let feasibilityStatus = 'Factible';

        if (rawEoq >= minQ && rawEoq <= maxQ) {
          isFeasible = true;
          actualQ = rawEoq;
          feasibilityStatus = 'Sí';
        } else if (rawEoq < minQ) {
          isFeasible = false;
          actualQ = minQ;
          feasibilityStatus = `Ajustado a ${minQ}`;
        } else {
          isFeasible = false;
          actualQ = maxQ;
          feasibilityStatus = `Ajustado a ${maxQ}`;
        }

        const annualHoldingCost = (actualQ / 2) * H;
        const annualSetupCost = (D / actualQ) * S;
        const annualProductCost = D * C;
        const totalCost = annualHoldingCost + annualSetupCost + annualProductCost;

        return {
          rangeLabel: `${minQ} - ${maxQ === Infinity ? '∞' : maxQ}`,
          minQty: minQ,
          maxQty: maxQ,
          unitPrice: C,
          holdingCostApplied: H,
          rawEoq,
          actualQ,
          isFeasible,
          feasibilityStatus,
          annualHoldingCost,
          annualSetupCost,
          annualProductCost,
          totalCost
        };
      });

      let bestTier = evaluatedTiers[0];
      evaluatedTiers.forEach(t => {
        if (t.totalCost < bestTier.totalCost) bestTier = t;
      });

      const reorderPoint = (D / opDays) * Number(params.leadTimeDays || 0);

      results = { evaluatedTiers, bestTier, reorderPoint, eoq: bestTier.actualQ, totalCost: bestTier.totalCost };
      systemPrompt = `Eres un Consultor Senior en Logística y Compras. Analiza los resultados del modelo de EOQ con Descuentos por Cantidad. Explica en detalle por qué el lote óptimo final de ${bestTier.actualQ.toFixed(2)} unidades (Rango ${bestTier.rangeLabel}) minimiza el costo total acumulado ($${bestTier.totalCost.toFixed(2)}) comparando el costo de oportunidad del inventario vs el descuento unitario.`;
    
    } else if (modelType === 'EPQ') {
      const { demand, setupCost, holdingCost, unitCost, leadTimeDays, annualProductionRate, dailyProductionRate, operatingDays } = params;
      const D = Number(demand);
      const S = Number(setupCost);
      const H = Number(holdingCost);
      const C = Number(unitCost || 0);
      const L = Number(leadTimeDays || 0);
      const opDays = Number(operatingDays || 365);

      const d_rate = D / opDays;
      let p_rate = dailyProductionRate ? Number(dailyProductionRate) : (annualProductionRate ? Number(annualProductionRate) / opDays : 0);
      if (p_rate <= 0 && annualProductionRate) {
        p_rate = Number(annualProductionRate) / opDays;
      }

      if (p_rate <= d_rate) {
        return res.status(400).json({ success: false, error: `La tasa de producción diaria (p = ${p_rate.toFixed(2)}) debe ser estrictamente mayor a la demanda diaria (d = ${d_rate.toFixed(2)}).` });
      }

      const productionFactor = 1 - (d_rate / p_rate); // (1 - d/p)
      const epq = Math.sqrt((2 * D * S) / (H * productionFactor));
      const maxInventory = epq * productionFactor;
      const averageInventory = maxInventory / 2;

      const annualRuns = D / epq;
      const productionPhaseDays = epq / p_rate; // tp
      const demandOnlyPhaseDays = maxInventory / d_rate; // td
      const cycleTimeDays = epq / d_rate; // T en días

      const annualSetupCost = annualRuns * S;
      const annualHoldingCost = averageInventory * H;
      const annualProductCost = D * C;
      const totalCost = annualSetupCost + annualHoldingCost + annualProductCost;
      const reorderPoint = d_rate * L;

      results = {
        epq,
        maxInventory,
        averageInventory,
        productionFactor,
        annualRuns,
        productionPhaseDays,
        demandOnlyPhaseDays,
        cycleTimeDays,
        annualSetupCost,
        annualHoldingCost,
        annualProductCost,
        totalCost,
        reorderPoint,
        d_rate,
        p_rate
      };

      systemPrompt = `Eres un Consultor Senior en Gestión de Operaciones de Fabricación. Analiza este modelo EPQ (Lote Económico de Producción). Explica cómo la producción gradual a una tasa diaria p de ${p_rate.toFixed(2)} u/día frente a una demanda d de ${d_rate.toFixed(2)} u/día reduce el inventario máximo acumulado a ${maxInventory.toFixed(2)} unidades debido al factor de ajuste de producción (1 - d/p = ${productionFactor.toFixed(4)}). Detalla las fases del ciclo de dientes de sierra: fase de producción tp (${productionPhaseDays.toFixed(1)} días) y fase de agotamiento td (${demandOnlyPhaseDays.toFixed(1)} días).`;

    } else if (modelType === 'BACKORDER') {
      const { demand, setupCost, holdingCost, unitCost, leadTimeDays, backorderCostPerUnitYear, operatingDays } = params;
      const D = Number(demand);
      const S = Number(setupCost);
      const H = Number(holdingCost);
      const C = Number(unitCost || 0);
      const Cb = Number(backorderCostPerUnitYear);
      const L = Number(leadTimeDays || 0);
      const opDays = Number(operatingDays || 365);

      const d_rate = D / opDays;

      const q_star = Math.sqrt(((2 * D * S) / H) * ((H + Cb) / Cb));
      const maxBackorder = q_star * (H / (H + Cb)); // S* o B*
      const maxInventory = q_star - maxBackorder; // Imax

      const annualOrders = D / q_star;
      const timeWithStockDays = maxInventory / d_rate; // t1
      const timeInBackorderDays = maxBackorder / d_rate; // t2
      const cycleTimeDays = q_star / d_rate; // T en días

      const annualSetupCost = annualOrders * S;
      const annualHoldingCost = ((maxInventory * maxInventory) / (2 * q_star)) * H;
      const annualBackorderCost = ((maxBackorder * maxBackorder) / (2 * q_star)) * Cb;
      const annualProductCost = D * C;
      const totalCost = annualSetupCost + annualHoldingCost + annualBackorderCost + annualProductCost;
      const reorderPoint = d_rate * L;

      results = {
        q_star,
        maxBackorder,
        maxInventory,
        annualOrders,
        timeWithStockDays,
        timeInBackorderDays,
        cycleTimeDays,
        annualSetupCost,
        annualHoldingCost,
        annualBackorderCost,
        annualProductCost,
        totalCost,
        reorderPoint
      };

      systemPrompt = `Eres un Consultor Senior en Supply Chain. Analiza este modelo de EOQ con Faltantes Planeados (Pedidos Atrasados). Explica por qué tolerar un máximo de ${maxBackorder.toFixed(2)} unidades en escasez (S*) genera ahorros logísticos reduciendo el inventario máximo a ${maxInventory.toFixed(2)} u. Detalla el ciclo operacional: t1 (${timeWithStockDays.toFixed(1)} días con stock disponible) y t2 (${timeInBackorderDays.toFixed(1)} días en espera de reposición).`;

    } else if (modelType === 'PROBABILISTIC') {
      const { demand, setupCost, holdingCost, unitCost, leadTimeDays, stdDevDemandDaily, stdDevLeadTimeDays, serviceLevelPercent } = params;
      const D = Number(demand);
      const S = Number(setupCost);
      const H = Number(holdingCost);
      const C = Number(unitCost || 0);
      const L = Number(leadTimeDays || 0);
      const sigD = Number(stdDevDemandDaily || 0);
      const sigL = Number(stdDevLeadTimeDays || 0);
      const sl = Number(serviceLevelPercent || 95);

      const d_daily = D / 365;
      const eoq = Math.sqrt((2 * D * S) / H);
      
      let Z = 1.645;
      if (sl >= 99) Z = 2.33;
      else if (sl >= 98) Z = 2.05;
      else if (sl >= 95) Z = 1.645;
      else if (sl >= 90) Z = 1.28;

      const combinedStdDev = Math.sqrt(L * (sigD * sigD) + (d_daily * d_daily) * (sigL * sigL));
      const safetyStock = Z * combinedStdDev;
      const reorderPoint = (d_daily * L) + safetyStock;

      const annualHoldingCost = ((eoq / 2) + safetyStock) * H;
      const annualSetupCost = (D / eoq) * S;
      const annualProductCost = D * C;
      const totalCost = annualHoldingCost + annualSetupCost + annualProductCost;

      results = { eoq, safetyStock, reorderPoint, combinedStdDev, Z, annualHoldingCost, annualSetupCost, annualProductCost, totalCost };
      systemPrompt = `Eres un Consultor Senior en Logística y Control de Inventarios Estocásticos. Analiza este modelo de Punto de Reorden Probabilístico con Nivel de Servicio del ${sl}%. Explica el rol vital del Stock de Seguridad (${safetyStock.toFixed(2)} unidades) para proteger la operación ante fluctuaciones de la demanda o demoras en el lead time.`;

    } else if (modelType === 'PERIODIC_REVIEW') {
      const { reviewPeriodDays, leadTimeDays, meanDemandReviewPlusLead, stdDevReviewPlusLead, onHandStock, unitCost, holdingCostRate, serviceLevelPercent } = params;
      const T = Number(reviewPeriodDays);
      const L = Number(leadTimeDays);
      const mu = Number(meanDemandReviewPlusLead);
      const sigma = Number(stdDevReviewPlusLead);
      const H_stock = Number(onHandStock || 0);
      const sl = Number(serviceLevelPercent || 99);

      let Z = 2.33;
      if (sl >= 99) Z = 2.33;
      else if (sl >= 95) Z = 1.645;
      else if (sl >= 90) Z = 1.28;

      const targetReplenishmentLevel = mu + (Z * sigma); // M
      const orderQuantity = Math.max(0, targetReplenishmentLevel - H_stock); // Q = M - H
      const safetyStock = Z * sigma;

      results = { targetReplenishmentLevel, orderQuantity, safetyStock, Z, reviewPeriodDays: T, leadTimeDays: L, onHandStock: H_stock };
      systemPrompt = `Eres un Consultor Senior en Gestión de Inventarios de Revisión Periódica. Explica el funcionamiento de la reposición hasta el Nivel Blanco M (${targetReplenishmentLevel.toFixed(2)} u) al cabo del ciclo de ${T} días. Explica por qué se deben pedir exactamente ${orderQuantity.toFixed(2)} unidades dado el inventario disponible actual de ${H_stock} u.`;
    }

    let explanation = 'Cálculo del modelo ampliado completado.';
    try {
      const response = await groq.chat.completions.create({
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: JSON.stringify(results) }
        ],
        model: 'llama-3.3-70b-versatile',
        temperature: 0.3,
        max_tokens: 1000
      });
      explanation = response.choices[0]?.message?.content || explanation;
    } catch (gErr) {
      console.warn('⚠️ Error al generar explicación con Groq:', gErr.message);
    }

    res.json({ success: true, data: results, explanation });
  } catch (error) {
    console.error('❌ Error en /api/inventory-extended-solve:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Endpoint POST /api/inventory-abc-xyz
 * Clasifica una lista de SKUs en la Matriz 3x3 ABC/XYZ
 */
app.post('/api/inventory-abc-xyz', async (req, res) => {
  try {
    const { items } = req.body; // Array de { sku, name, annualDemand, unitCost, dailyDemandStdDev }
    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, error: 'Se requiere un arreglo de items de inventario.' });
    }

    // 1. Calcular Valor Anual (D * C) y Coeficiente de Variación CV
    let totalAnnualValue = 0;
    const processed = items.map(item => {
      const D = Number(item.annualDemand || 0);
      const C = Number(item.unitCost || 0);
      const annualValue = D * C;
      totalAnnualValue += annualValue;

      const dailyDemand = D / 365;
      const stdDev = Number(item.dailyDemandStdDev || (dailyDemand * 0.25));
      const cv = dailyDemand > 0 ? (stdDev / dailyDemand) : 0;

      return { ...item, annualValue, cv };
    });

    // 2. Ordenar por Valor Anual Decreciente para Clasificación ABC
    processed.sort((a, b) => b.annualValue - a.annualValue);

    let cumulativeValue = 0;
    const classified = processed.map(item => {
      cumulativeValue += item.annualValue;
      const cumulativeValuePercent = totalAnnualValue > 0 ? (cumulativeValue / totalAnnualValue) * 100 : 0;

      let abcClass = 'C';
      if (cumulativeValuePercent <= 80) abcClass = 'A';
      else if (cumulativeValuePercent <= 95) abcClass = 'B';

      let xyzClass = 'X';
      if (item.cv > 0.5) xyzClass = 'Z';
      else if (item.cv > 0.2) xyzClass = 'Y';

      let recommendedPolicy = 'Revisión periódica básica y stock mínimo';
      if (abcClass === 'A' && xyzClass === 'X') recommendedPolicy = 'Control continuo JIT con reposición EOQ estricta.';
      else if (abcClass === 'A' && xyzClass === 'Z') recommendedPolicy = 'Control estricto con amortiguadores Min/Max e inspección frecuente.';
      else if (abcClass === 'B') recommendedPolicy = 'Revisión periódica quincenal con Stock de Seguridad moderado.';

      return {
        ...item,
        cumulativeValuePercent: Number(cumulativeValuePercent.toFixed(2)),
        abcClass,
        xyzClass,
        recommendedPolicy
      };
    });

    res.json({ success: true, data: { classified, totalAnnualValue } });
  } catch (error) {
    console.error('❌ Error en /api/inventory-abc-xyz:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Endpoint POST /api/orchestrate-replenishment
 * Ejecuta la orquestación de red (Dijkstra) y genera el borrador de PO con la IA prescriptiva
 */
app.post('/api/orchestrate-replenishment', async (req, res) => {
  try {
    const poDraft = await handleReplenishmentOrchestration(groq, req.body);
    res.json({ success: true, data: poDraft });
  } catch (error) {
    console.error('❌ Error en /api/orchestrate-replenishment:', error);
    res.status(500).json({ success: false, error: error.message });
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

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Servir archivos estáticos del frontend
app.use(express.static(path.join(__dirname, '../frontend/dist')));

// Cualquier ruta que no sea de la API sirve el index.html del frontend
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/dist/index.html'));
});

// Iniciar servidor
app.listen(port, () => {
  console.log(`✅ Servidor ejecutándose en http://localhost:${port}`);
  console.log(`📝 POST /api/optimize - Resolver problemas de PL`);
  console.log(`🤖 POST /api/generate-model - Generar modelo desde texto`);
  console.log(`📦 POST /api/inventory-solve - Resolver modelo de inventarios (EOQ)`);
  console.log(`❤️  GET /api/health - Estado del servidor`);
});
