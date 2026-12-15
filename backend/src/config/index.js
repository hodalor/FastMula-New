require("dotenv").config();

const sanitizeMongoUri = (value = "") =>
  String(value || "")
    .trim()
    .replace(/^MONGODB_URI=/i, "")
    .replace(/^MONGO_URI=/i, "")
    .trim();

module.exports = {
  baseUrl: process.env.BASE_URL || process.env.BACKEND_BASE_URL || "",
  merchantId: process.env.MERCHANT_ID,
  myApiKey: process.env.API_KEY,
  myApiID: process.env.API_ID,
  paymentBaseUrl: process.env.PAYMENT_URL,
  callbackUrl: process.env.callbackURl,
  nsanoApiKey: process.env.NSANO_API_KEY,
  nsanoApiEndpoint: process.env.NSANO_API_ENDPOINT,
  paystackSecretKey: process.env.PAYSTACK_SECRET_KEY,
  paystackPublicKey: process.env.PAYSTACK_PUBLIC_KEY,
  paystackBaseUrl: process.env.PAYSTACK_BASE_URL || "https://api.paystack.co",
  paystackCallbackUrl: process.env.PAYSTACK_CALLBACK_URL,
  paystackCurrency: process.env.PAYSTACK_CURRENCY || "GHS",
  paystackMtnBankCode: process.env.PAYSTACK_MTN_BANK_CODE,
  paystackAirtelBankCode: process.env.PAYSTACK_AIRTEL_BANK_CODE,
  paystackZamtelBankCode: process.env.PAYSTACK_ZAMTEL_BANK_CODE,
  bridgeBaseUrl: process.env.BRIDGE_BASE_URL || "https://api.bridgeagw.com",
  bridgeApiUsername: process.env.BRIDGE_API_USERNAME,
  bridgeApiPassword: process.env.BRIDGE_API_PASSWORD,
  bridgeServiceId: process.env.BRIDGE_SERVICE_ID,
  bridgeCallbackUrl: process.env.BRIDGE_CALLBACK_URL,
  bridgeCurrencyCode: process.env.BRIDGE_CURRENCY_CODE || "GHS",
  bridgeCurrencyValue: process.env.BRIDGE_CURRENCY_VALUE || "1",
  database: sanitizeMongoUri(process.env.MONGO_URI || process.env.MONGODB_URI),
  server: {
    port: process.env.PORT,
  },

  //reduse expiry time
  jwt: {
    secret: process.env.JWT_SECRET || "",
    expiresIn: process.env.JWT_EXPIRES_IN || "365d",
  },
};
