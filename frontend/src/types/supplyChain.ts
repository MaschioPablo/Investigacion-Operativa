export type InventoryModelType = 
  | 'EOQ'
  | 'QUANTITY_DISCOUNT'
  | 'EPQ'
  | 'BACKORDER'
  | 'PROBABILISTIC'
  | 'PERIODIC_REVIEW'
  | 'ABC_XYZ';

export interface GlobalOperatingConfig {
  nodeId: string;
  nodeName: string;
  operatingDaysPerYear: number; // 250 - 365
  holdingCostRate: number; // Tasa i (ej: 0.20 para 20% anual)
  defaultServiceLevel: number; // Z factor (ej: 0.95 -> 1.645)
}

export interface EOQParams {
  demand: number | '';
  setupCost: number | '';
  holdingCost: number | ''; // o i * C
  unitCost: number | '';
  leadTimeDays: number | '';
  operatingDays?: number | '';
}

export interface DiscountTier {
  id?: string;
  minQty: number | '';
  maxQty: number | typeof Infinity | '';
  discountPercent?: number | '';
  unitPrice: number | '';
}

export interface QuantityDiscountParams {
  demand: number | '';
  setupCost: number | '';
  holdingCostType: 'FIXED' | 'PERCENTAGE';
  holdingCost: number | '';
  holdingCostRate: number | '';
  unitCost: number | '';
  leadTimeDays: number | '';
  operatingDays?: number | '';
  tiers: DiscountTier[];
}

export interface EPQParams extends EOQParams {
  annualProductionRate: number | ''; // R o P (unidades/año)
  dailyProductionRate?: number | ''; // p (unidades/día)
}

export interface BackorderParams extends EOQParams {
  backorderCostPerUnitYear: number | ''; // Cb
}

export interface ProbabilisticParams extends EOQParams {
  stdDevDemandDaily: number | ''; // σD
  stdDevLeadTimeDays: number | ''; // σL
  serviceLevelPercent: number | ''; // ej 95
}

export interface PeriodicReviewParams {
  reviewPeriodDays: number | ''; // T
  leadTimeDays: number | ''; // L
  meanDemandReviewPlusLead: number | ''; // μ (demanda esperada en T+L)
  stdDevReviewPlusLead: number | ''; // σ (desviación en T+L)
  onHandStock: number | ''; // H (inventario disponible actual)
  unitCost: number | '';
  holdingCostRate: number | '';
  serviceLevelPercent: number | ''; // ej 99 -> Z=2.33
}

export interface ABCXYZItemInput {
  sku: string;
  name: string;
  annualDemand: number;
  unitCost: number;
  dailyDemandStdDev?: number;
}

export interface ABCXYZItemResult extends ABCXYZItemInput {
  annualValue: number;
  cumulativeValuePercent: number;
  abcClass: 'A' | 'B' | 'C';
  cv: number; // Coeficiente de variación
  xyzClass: 'X' | 'Y' | 'Z';
  recommendedPolicy: string;
}

export interface PurchaseOrderDraft {
  poNumber: string;
  createdAt: string;
  sku: string;
  skuName: string;
  quantityToOrder: number;
  destinationNodeId: string;
  destinationNodeName: string;
  suggestedSourceNodeId: string;
  suggestedSourceNodeName: string;
  optimalRouteNodes: string[];
  estimatedLeadTimeDays: number;
  totalEstimatedCost: {
    productCost: number;
    shippingCost: number;
    total: number;
  };
  technicalJustification: string;
  status: 'DRAFT' | 'APPROVED' | 'REJECTED';
}
