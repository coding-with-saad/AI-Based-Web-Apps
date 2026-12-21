import mongoose from 'mongoose';

/**
 * Connect to MongoDB using the connection string from the MONGODB_URI
 * environment variable. The string is never hardcoded in source code.
 */
export async function connectDB(uri = process.env.MONGODB_URI) {
  if (!uri || uri === 'your_mongodb_connection_string') {
    throw new Error(
      'MONGODB_URI is not configured. Copy server/.env.example to server/.env and set a real MongoDB connection string.'
    );
  }

  mongoose.connection.on('error', (error) => {
    console.error('MongoDB connection error:', error.message);
  });

  await mongoose.connect(uri, {
    // Fail quickly with a clear error instead of hanging when MongoDB is down.
    serverSelectionTimeoutMS: 10000,
  });

  console.log(`MongoDB connected: ${mongoose.connection.host}/${mongoose.connection.name}`);
  return mongoose.connection;
}

export async function disconnectDB() {
  await mongoose.disconnect();
}
