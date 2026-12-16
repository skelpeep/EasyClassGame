import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..');

dotenv.config({ path: path.join(rootDir, '.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const jwtSecret = process.env.JWT_SECRET || 'dev-insecure-jwt-secret-please-change';
const adminPassword = process.env.ADMIN_PASSWORD || 'admin123';

if (nodeEnv === 'production') {
  if (jwtSecret.length < 32 || jwtSecret.startsWith('replace-with-') || jwtSecret === 'change-this-to-a-long-random-secret' || jwtSecret === 'dev-insecure-jwt-secret-please-change') {
    throw new Error('Production requires a unique JWT_SECRET of at least 32 characters');
  }
  if (!process.env.ADMIN_PASSWORD || adminPassword.length < 12 || adminPassword === 'admin123' || adminPassword.startsWith('replace-with-')) {
    throw new Error('Production requires an explicit ADMIN_PASSWORD of at least 12 characters');
  }
}

export const config = {
  rootDir,
  port: Number(process.env.PORT || 3000),
  nodeEnv,
  dataDir: path.resolve(rootDir, process.env.DATA_DIR || './data'),
  jwtSecret,
  adminUsername: process.env.ADMIN_USERNAME || 'admin',
  adminPassword,
  trustedProxyIps: (process.env.TRUSTED_PROXY_IPS || '')
    .split(',')
    .map((ip) => ip.trim())
    .filter(Boolean),
  allowedLlmHosts: (process.env.ALLOWED_LLM_HOSTS || '')
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean),
  defaultLlmBaseUrl: process.env.LLM_BASE_URL || 'https://api.deepseek.com/v1',
  defaultLlmApiKey: process.env.LLM_API_KEY || '',
  defaultLlmModel: process.env.LLM_MODEL || 'deepseek-chat',
};
