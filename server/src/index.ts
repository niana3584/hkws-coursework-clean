import { createApp } from './app';
import { envConfig, isLicenseExpired } from './config/env';
import { startUploadCleanup } from './middleware/agentUpload';

let app;
try {
  app = createApp();
} catch {
  process.exit(1);
}

const host = envConfig.nodeEnv === 'production' ? '0.0.0.0' : '127.0.0.1';
const stopUploadCleanup = startUploadCleanup();
const server = app.listen(envConfig.port, host, () => {
  console.log('==============================================================');
  console.log(` 🚀 [智眸 HorizonQuote Backend] 已启动监听端口: ${envConfig.port}`);
  console.log(` 🏷️  出品方署名: ${envConfig.vendorBrandName} | 授权版本: ${envConfig.licenseEdition}`);
  console.log(
    ` 🔑 商业授权状态: ${
      isLicenseExpired()
        ? `已到期 (${envConfig.licenseExpiresAtRaw})`
        : envConfig.licenseExpiresAtRaw
        ? `有效至 ${envConfig.licenseExpiresAtRaw}`
        : '长期有效'
    }`
  );
  console.log(
    ` 🤖 配单模型: ${envConfig.quoteLlm.model} | 话术模型: ${envConfig.scriptLlm.model}${
      envConfig.fallbackLlm ? ` | 容灾模型: ${envConfig.fallbackLlm.model}` : ''
    }`
  );
  if (!envConfig.quoteLlm.apiKey) {
    console.warn(
      ' ⚠️  警告: LLM_API_KEY 当前为空！登录与手动报价可用，请在 .env 中配置 API Key 以启用 AI 功能。'
    );
  }
  console.log('==============================================================');
});

function gracefulShutdown(signal: string) {
  stopUploadCleanup();
  console.log(`\n[Shutdown] 收到 ${signal} 信号，正在安全关闭 HTTP 连接...`);
  server.close(() => {
    console.log('[Shutdown] 后端服务已安全退出。');
    process.exit(0);
  });
  setTimeout(() => {
    process.exit(1);
  }, 8000).unref();
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
