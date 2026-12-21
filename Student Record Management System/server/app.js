import express from 'express';
import cors from 'cors';
import studentRoutes from './routes/studentRoutes.js';
import { notFound, errorHandler } from './middleware/errorMiddleware.js';

const app = express();

// Allow the React frontend (running on another origin/port) to call this API.
app.use(cors());

// Parse JSON request bodies. Limits the body size to reduce abuse.
app.use(express.json({ limit: '10kb' }));

// Student API routes.
app.use('/api/students', studentRoutes);

// Unknown routes -> 404 JSON response.
app.use(notFound);

// Central error handler. Must be the last middleware.
app.use(errorHandler);

export default app;
