import express from 'express';
import cors from 'cors';
import solver from 'javascript-lp-solver';
import Groq from 'groq-sdk';

const app = express();
const port = 3000;

// Inicializar Groq con la clave proporcionada
const groq = new Groq({ apiKey: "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" });

app.use(cors());
app.use(express.json());

app.post('/api/optimize', (req, res) => {
    try {
        const { optimize, c1, c2, constraints } = req.body;

        // Estructura dinámica para javascript-lp-solver
        const model = {
            "optimize": "Z",
            "opType": optimize, // "max" o "min"
            "constraints": {},
            "variables": {
                "x1": { "Z": c1 },
                "x2": { "Z": c2 }
            }
        };

        // Construir restricciones dinámicamente
        constraints.forEach((c, index) => {
            const constraintName = `R${index}`;
            model.constraints[constraintName] = { [c.op]: c.b };
            model.variables.x1[constraintName] = c.a1;
            model.variables.x2[constraintName] = c.a2;
        });

        const results = solver.Solve(model);
        
        res.json({
            success: true,
            data: results
        });

    } catch (error) {
        console.error("Error al calcular la optimización:", error);
        res.status(500).json({ success: false, error: error.message });
    }
});

// Endpoint para procesar el lenguaje natural con Llama 3 (Groq)
app.post('/api/generate-model', async (req, res) => {
    try {
        const { prompt } = req.body;
        
        const systemMessage = `Eres un experto en investigación operativa. Tu trabajo es leer el texto del problema y extraer el modelo matemático de programación lineal (de 2 variables X1 y X2).
DEBES devolver ÚNICAMENTE un objeto JSON válido, sin texto adicional, sin código markdown, solo el JSON crudo con esta estructura exacta:
{
  "optimize": "max" o "min",
  "c1": numero (coeficiente de X1 en la función objetivo),
  "c2": numero (coeficiente de X2),
  "constraints": [
    { "a1": numero, "a2": numero, "op": "min"|"max"|"equal", "b": numero }
  ]
}
Recuerda: 
- "max" significa "menor o igual" (<=) para la restricción (ej: no sobrepasar un límite de horas).
- "min" significa "mayor o igual" (>=) para la restricción.
- "equal" significa igual (=).`;

        const chatCompletion = await groq.chat.completions.create({
            messages: [
                { role: "system", content: systemMessage },
                { role: "user", content: prompt }
            ],
            model: "llama-3.1-8b-instant", 
            temperature: 0,
            response_format: { type: "json_object" }
        });

        const jsonText = chatCompletion.choices[0]?.message?.content;
        const modelData = JSON.parse(jsonText);

        res.json({ success: true, data: modelData });
    } catch (error) {
        console.error("Error AI:", error);
        res.status(500).json({ success: false, error: "Error al generar modelo con IA" });
    }
});

app.listen(port, () => {
    console.log(`🚀 Backend genérico de optimización corriendo en http://localhost:${port}`);
});
