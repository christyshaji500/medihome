// Settings for integration tests. MONGO_URL must point at a throwaway MongoDB (CI uses a service container).
process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test-jwt-secret-that-is-long-enough';
process.env.INTERNAL_API_KEY = process.env.INTERNAL_API_KEY || 'test-internal-key';
process.env.RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://127.0.0.1:1'; // events are best-effort; publish() never throws
process.env.LOG_LEVEL = 'silent';
