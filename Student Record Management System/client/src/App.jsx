import { Route, Routes } from 'react-router-dom';
import AppNavbar from './components/AppNavbar.jsx';
import Home from './pages/Home.jsx';
import NotFound from './pages/NotFound.jsx';

function App() {
  return (
    <div className="d-flex flex-column min-vh-100">
      <AppNavbar />
      <main className="flex-grow-1">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <footer className="bg-dark text-white-50 text-center py-3 small">
        Student Record Management System &mdash; Web Technology Lab Assignment 2
      </footer>
    </div>
  );
}

export default App;
