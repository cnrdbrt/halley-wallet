// Tests get their own database and Redis index, and fast mock settlement.
process.env.NODE_ENV = 'test';
process.env.MODE = 'mock';
process.env.DATABASE_URL = 'postgresql://halley:halley_dev@localhost:5432/halley_test?schema=public';
process.env.REDIS_URL = 'redis://localhost:6379/1';
process.env.JWT_SECRET = 'test-only-secret-0123456789abcdef0123456789abcdef';
process.env.DATA_KEY_HEX = 'ff'.repeat(32);
process.env.DEMO_SEED = 'true';
process.env.MOCK_WITHDRAWAL_MS = '300';
process.env.MOCK_FIAT_MS = '300';
process.env.AUTO_APPROVE_USD = '300';
