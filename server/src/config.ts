import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..');

dotenv.config({ path: path.join(rootDir, '.env') });

export const config = {
  rootDir,
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  dataDir: path.resolve(rootDir, process.env.DATA_DIR || './data'),
  jwtSecret: process.env.JWT_SECRET || 'dev-insecure-jwt-secret-please-change',
  adminUsername: process.env.ADMIN_USERNAME || 'admin',
  adminPassword: process.env.ADMIN_PASSWORD || 'admin123',
  defaultLlmBaseUrl: process.env.LLM_BASE_URL || 'https://api.deepseek.com/v1',
  defaultLlmApiKey: process.env.LLM_API_KEY || '',
  defaultLlmModel: process.env.LLM_MODEL || 'deepseek-chat',
};
