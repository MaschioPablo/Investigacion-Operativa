import { solveDijkstra, solveFordFulkerson } from './networkSolver.js';

/**
 * Red predefinida de distribución logística (Supply Chain Topology)
 */
export const DEFAULT_SUPPLY_NETWORK = {
  nodes: [
    { id: 'SUPPLIER_GLOBAL', label: 'Proveedor Central Alfa' },
    { id: 'HUB_LOGISTICO_NORTE', label: 'Hub Logístico Norte' },
    { id: 'HUB_LOGISTICO_SUR', label: 'Hub Logístico Sur' },
    { id: 'CD_CENTRAL', label: 'Centro de Distribución Central' },
    { id: 'NODE_SUCURSAL_OESTE', label: 'Sucursal Destino Oeste (Reabastecer)' }
  ],
  edges: [
    { id: 'e1', from: 'SUPPLIER_GLOBAL', to: 'HUB_LOGISTICO_NORTE', weight: 45, capacity: 1000, directed: true },
    { id: 'e2', from: 'SUPPLIER_GLOBAL', to: 'CD_CENTRAL', weight: 30, capacity: 1500, directed: true },
    { id: 'e3', from: 'HUB_LOGISTICO_NORTE', to: 'NODE_SUCURSAL_OESTE', weight: 25, capacity: 500, directed: true },
    { id: 'e4', from: 'CD_CENTRAL', to: 'HUB_LOGISTICO_SUR', weight: 15, capacity: 800, directed: true },
    { id: 'e5', from: 'HUB_LOGISTICO_SUR', to: 'NODE_SUCURSAL_OESTE', weight: 10, capacity: 600, directed: true },
    { id: 'e6', from: 'CD_CENTRAL', to: 'NODE_SUCURSAL_OESTE', weight: 35, capacity: 400, directed: true }
  ]
};

/**
 * Función principal de Orquestación de Reabastecimiento e IA Prescriptiva
 */
export async function handleReplenishmentOrchestration(groqClient, payload) {
  const {
    targetNodeId = 'NODE_SUCURSAL_OESTE',
    targetNodeName = 'Sucursal Destino Oeste',
    sku = 'SKU-500',
    skuName = 'Artículo Pro',
    quantityToOrder = 450,
    modelApplied = 'PROBABILISTIC',
    currentStock = 45,
    calculatedROP = 120,
    unitCost = 15
  } = payload;

  const network = DEFAULT_SUPPLY_NETWORK;
  const candidateSources = ['SUPPLIER_GLOBAL', 'CD_CENTRAL', 'HUB_LOGISTICO_NORTE'];
  
  let bestSource = null;
  let bestRoute = null;
  let minCost = Infinity;

  // Evaluar ruta óptima desde cada origen candidato hacia el destino usando Dijkstra
  for (const sourceId of candidateSources) {
    const res = solveDijkstra(network.nodes, network.edges, sourceId, targetNodeId);
    if (res.success) {
      // Extraer el costo acumulado desde los detalles o recalculando
      const match = res.details.match(/Costo acumulado:\s*(\d+(?:\.\d+)?)/);
      const cost = match ? parseFloat(match[1]) : 50;
      
      if (cost < minCost) {
        minCost = cost;
        bestSource = sourceId;
        bestRoute = res;
      }
    }
  }

  if (!bestSource) {
    bestSource = 'CD_CENTRAL';
    bestRoute = { pathNodes: ['CD_CENTRAL', 'NODE_SUCURSAL_OESTE'] };
    minCost = 35;
  }

  const sourceNode = network.nodes.find(n => n.id === bestSource) || { label: bestSource };
  const shippingCostPerUnit = minCost * 0.1; // Flete ponderado
  const productCost = Number(quantityToOrder) * Number(unitCost);
  const totalShipping = shippingCostPerUnit * Number(quantityToOrder);
  const totalCost = productCost + totalShipping;
  const estimatedLeadTime = (minCost / 10).toFixed(1);

  // Generar Explicación Prescriptiva con Groq (LLM)
  let technicalJustification = 'Reabastecimiento recomendado por alcance de ROP.';
  try {
    const systemPrompt = `Eres un Director Senior de Cadena de Suministro (CSO). Se ha activado automáticamente un evento de reabastecimiento en la red.
Datos del evento:
- SKU: ${sku} (${skuName})
- Modelo Aplicado: ${modelApplied}
- Stock Actual: ${currentStock} unidades (Punto de Reorden ROP: ${calculatedROP})
- Cantidad a Pedir: ${quantityToOrder} unidades
- Origen Sugerido por Algoritmo Dijkstra: ${sourceNode.label} (${bestSource})
- Ruta Mínima Resuelta: ${bestRoute.pathNodes.join(' -> ')}
- Lead Time Estimado de Red: ${estimatedLeadTime} días hábiles
- Costo Total Estimado: $${totalCost.toFixed(2)} (Producto: $${productCost.toFixed(2)}, Flete Red: $${totalShipping.toFixed(2)})

Redacta un informe prescriptivo ejecutivo de 2 párrafos para el Panel de Decisión.
En el párrafo 1, explica matemáticamente por qué el modelo de inventarios exige emitir la Orden de Compra (PO) en este momento exacto para evitar roturas de stock o sobrecostos.
En el párrafo 2, explica por qué la ruta logísticamente optimizada por el motor de redes (Dijkstra) garantiza la combinación de costo de flete y velocidad de transporte ideal para el negocio. Usa formato Markdown limpio.`;

    const response = await groqClient.chat.completions.create({
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: 'Generar recomendación ejecutiva para Orden de Compra.' }
      ],
      model: 'llama-3.3-70b-versatile',
      temperature: 0.3,
      max_tokens: 600
    });

    technicalJustification = response.choices[0]?.message?.content || technicalJustification;
  } catch (err) {
    console.warn('⚠️ Error al generar justificación prescriptiva con Groq:', err.message);
  }

  const poNumber = `PO-2026-${Math.floor(1000 + Math.random() * 9000)}`;

  return {
    poNumber,
    createdAt: new Date().toISOString(),
    sku,
    skuName,
    quantityToOrder: Number(quantityToOrder),
    destinationNodeId: targetNodeId,
    destinationNodeName: targetNodeName,
    suggestedSourceNodeId: bestSource,
    suggestedSourceNodeName: sourceNode.label,
    optimalRouteNodes: bestRoute.pathNodes,
    estimatedLeadTimeDays: Number(estimatedLeadTime),
    totalEstimatedCost: {
      productCost,
      shippingCost: totalShipping,
      total: totalCost
    },
    technicalJustification,
    status: 'DRAFT'
  };
}
