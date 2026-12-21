import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { connectDB, disconnectDB } from './config/db.js';
import app from './app.js';

// Always load server/.env, regardless of the directory the command runs from.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '.env'), quiet: true });

const PORT = Number(process.env.PORT) || 5000;

const startServer = async () => {
  // 1. Connect to MongoDB first. Without a database the API is not usable.
  try {
    await connectDB(process.env.MONGODB_URI);
  } catch (error) {
    console.error('Failed to connect to MongoDB:', error.message);
    console.error(
      'Fix: copy server/.env.example to server/.env and set MONGODB_URI to a running MongoDB instance. ' +
        'See README.md for local and MongoDB Atlas setup instructions.'
    );
    process.exit(1);
  }

  // 2. Start listening for HTTP requests.
  const server = app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
    console.log(`API base URL: http://localhost:${PORT}/api/students`);
  });

  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`Port ${PORT} is already in use. Set a different PORT in server/.env.`);
    } else {
      console.error('Server error:', error.message);
    }
    process.exit(1);
  });

  // 3. Close the HTTP server and the database connection cleanly on exit.
  const shutdown = (signal) => {
    console.log(`\n${signal} received. Shutting down...`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
};

startServer();
