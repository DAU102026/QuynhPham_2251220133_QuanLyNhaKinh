/**
 * Schema mặc định rỗng cho module Báo cáo & Thống kê
 * Không chứa số liệu mẫu hoặc giá trị set cứng.
 */

export const mockReportData = {
  kpis: {
    totalCycles: 0,
    activeGreenhouses: 0,
    totalGreenhouses: 0,
    activeBeds: 0,
    totalBeds: 0,
    targetYieldKg: 0,
    actualYieldKg: 0,
    completionRate: 0,
  },
  cropCycleStatusDistribution: [],
  cropCyclesList: [],
  productionTrends: {
    byDay: [],
    byWeek: [],
    byMonth: [],
  },
  cropComposition: [],
  seedStats: {
    totalSeedsUsed: 0,
    seedsInStock: 0,
    activeBatches: 0,
    exhaustedBatches: 0,
  },
  environmentMetrics: {
    temperature: { avg: "0.0", min: "0.0", max: "0.0", unit: "°C" },
    soilMoisture: { avg: "0.0", min: "0.0", max: "0.0", unit: "%" },
    airHumidity: { avg: "0.0", min: "0.0", max: "0.0", unit: "%" },
    light: { avg: 0, min: 0, max: 0, unit: "lux" },
  },
  environmentTimeline: [],
  alertStats: {
    total: 0,
    temperature: 0,
    humidity: 0,
    light: 0,
    other: 0,
    bySeverity: { critical: 0, warning: 0, normal: 0 },
  },
  alertsList: [],
  seedInventory: {
    totalBatches: 0,
    byStatus: { available: 0, reserved: 0, exhausted: 0, discontinued: 0 },
    byQuality: { passed: 0, testing: 0, failed: 0 },
  },
  productReport: {
    totalHarvestedKg: 0,
    inStockKg: 0,
    exportedKg: 0,
    rejectedKg: 0,
    totalProductBatches: 0,
    harvestByCrop: [],
  },
  traceabilityReport: {
    totalTracedLots: 0,
    completeProfileLots: 0,
    incompleteProfileLots: 0,
    totalScanCount: 0,
    completionRate: 0,
    lifecycleFlow: [],
  },
  cropEfficiencyTable: [],
};

export default mockReportData;
