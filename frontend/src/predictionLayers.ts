const predictionIds = new Set([
  "ml_mvc_rf_prediction", "ml_mvc_xgb_prediction",
  "ml_non_mvc_rf_prediction", "ml_non_mvc_xgb_prediction",
]);

export function isPredictionLayer(id: string): boolean {
  return predictionIds.has(id);
}

export function predictionDescription(id: string) {
  return {
    category: id.startsWith("ml_non_mvc_") ? "Non-MVC" : "MVC",
    model: id.endsWith("_rf_prediction") ? "Random forest (RF)" : "XGBoost (XGB)",
  };
}
