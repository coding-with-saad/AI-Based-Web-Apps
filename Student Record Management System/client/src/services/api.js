import axios from 'axios';

// Base URL of the Express API. It can be overridden with VITE_API_BASE_URL
// in client/.env (see client/.env.example).
const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api',
  headers: { 'Content-Type': 'application/json' },
  timeout: 10000,
});

export default api;
