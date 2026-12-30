import 'dotenv/config';
import mysql from 'mysql2/promise';

export const env = {
  port: Number(process.env.PORT ?? 4000),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  awsRegion: process.env.AWS_REGION ?? 'eu-west-3',
  cognitoUserPoolId: process.env.COGNITO_USER_POOL_ID ?? '',
  cognitoClientId: process.env.COGNITO_CLIENT_ID ?? '',
  cognitoIssuer:
    process.env.COGNITO_ISSUER ||
    (process.env.COGNITO_USER_POOL_ID
      ? `https://cognito-idp.${process.env.AWS_REGION ?? 'eu-west-3'}.amazonaws.com/${process.env.COGNITO_USER_POOL_ID}`
      : ''),
  db: {
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 3306),
    database: process.env.DB_NAME ?? 'lifelink_237',
    user: process.env.DB_USER ?? 'root',
    password: process.env.DB_PASSWORD ?? '',
  },
};

export const pool = mysql.createPool({
  host: env.db.host,
  port: env.db.port,
  database: env.db.database,
  user: env.db.user,
  password: env.db.password,
  allowPublicKeyRetrieval: true,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});