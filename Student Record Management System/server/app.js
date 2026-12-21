import express from 'express';
import cors from 'cors';

const app = express();

// Allow the React frontend (running on another origin/port) to call this API.
app.use(cors());

// Parse JSON request bodies. Limits the body size to reduce abuse.
app.use(express.json({ limit: '10kb' }));

// Student API routes will be mounted here in the next step.
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: 'The requested route was not found',
  });
});

export default app;
