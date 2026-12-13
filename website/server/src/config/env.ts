import dotenv from 'dotenv';
import path from 'path';

// The website server has its own settings file, website/server/.env. It shares nothing with the ERP.
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function optional(name: string, fallback = ''): string {
  const value = process.env[name];
  return value === undefined ? fallback : value.trim();
}

function required(name: string, fallbackForDev?: string): string {
  const value = optional(name);
  if (value) return value;
  if (fallbackForDev !== undefined && optional('NODE_ENV', 'development') !== 'production') return fallbackForDev;
  throw new Error(`Missing required environment variable ${name}.`);
}

function origin(name: string, fallback: string): string {
  const value = optional(name, fallback).replace(/\/$/, '');
  if (!/^https?:\/\/[A-Za-z0-9.-]+(?::\d+)?$/i.test(value)) throw new Error(`${name} must be an origin such as ${fallback}.`);
  return value;
}

const nodeEnv = optional('NODE_ENV', 'development');
if (!['development', 'test', 'production'].includes(nodeEnv)) throw new Error('NODE_ENV must be development, test, or production.');

const dbName = required('DB_NAME', nodeEnv === 'test' ? 'bajogo_website_test' : 'bajogo_website');
if (!/^[A-Za-z0-9_]+$/.test(dbName)) throw new Error('DB_NAME may contain only letters, numbers, and underscores.');

const jwtSecret = required('JWT_SECRET', 'development-only-website-secret-change-me-0123456789');
if (nodeEnv === 'production' && jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters.');

export const env = {
  nodeEnv,
  isProduction: nodeEnv === 'production',
  isTest: nodeEnv === 'test',
  port: Number(optional('PORT', '4200')),
  host: optional('HOST', '127.0.0.1') || '127.0.0.1',
  trustProxy: optional('TRUST_PROXY', 'false') === 'true',
  websitePublicUrl: origin('WEBSITE_PUBLIC_URL', 'http://127.0.0.1:5174'),
  jwtSecret,
  sessionHours: Number(optional('SESSION_HOURS', '12')),
  bcryptRounds: Number(optional('BCRYPT_ROUNDS', nodeEnv === 'test' ? '4' : '12')),
  db: {
    host: optional('DB_HOST', '127.0.0.1'),
    port: Number(optional('DB_PORT', '5432')),
    user: required('DB_USER', 'postgres'),
    password: optional('DB_PASSWORD'),
    name: dbName,
  },
  mail: {
    provider: (nodeEnv !== 'test' && optional('SMTP_HOST') ? 'smtp' : 'log') as 'smtp' | 'log',
    host: optional('SMTP_HOST'),
    port: Number(optional('SMTP_PORT', '587')),
    secure: optional('SMTP_SECURE', optional('SMTP_PORT', '587') === '465' ? 'true' : 'false') === 'true',
    user: optional('SMTP_USER'),
    password: optional('SMTP_PASSWORD'),
    from: optional('MAIL_FROM'),
    /** Where new enquiries and job applications are reported. Falls back to the email in Website settings. */
    enquiryNotifyTo: optional('ENQUIRY_NOTIFY_EMAIL'),
  },
};

if (env.mail.provider === 'smtp' && !env.mail.from) {
  throw new Error('MAIL_FROM is required when SMTP_HOST is set, for example "BAJOGO ENTERPRISE <info@bajogoenterprise.com>".');
}
