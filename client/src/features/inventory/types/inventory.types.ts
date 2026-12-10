export interface InventoryCategorySummary {
  category: string;
  itemCount: number;
  totalQuantity: number;
}

export type InventorySummary = InventoryCategorySummary[];
