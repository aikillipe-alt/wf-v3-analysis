window.WFV3_LIVE_COUNTER = {
  // Paste your deployed Google Apps Script Web App URL here.
  // Example: https://script.google.com/macros/s/AKfycbw2C55RJJDCDuIPlB1tCsPHuQRe_j4evZqKX7q31v4X3ylN2Pld4AYvTwXZ1pgWdtwG7Q/exec
  endpoint: "https://script.google.com/macros/s/AKfycbw2C55RJJDCDuIPlB1tCsPHuQRe_j4evZqKX7q31v4X3ylN2Pld4AYvTwXZ1pgWdtwG7Q/exec",

  // Google Sheets is for approximate total / active-today stats.
  // Keep this high for Sheets. True live online counts need a real backend.
  pingIntervalMs: 3600000
};
