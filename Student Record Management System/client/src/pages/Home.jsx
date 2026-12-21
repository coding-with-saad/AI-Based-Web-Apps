import { useEffect, useState } from 'react';
import { Alert, Badge, Button, Card, Col, Container, Row, Spinner } from 'react-bootstrap';
import api from '../services/api.js';

function Home() {
  const [status, setStatus] = useState('checking');
  const [studentCount, setStudentCount] = useState(null);
  const [message, setMessage] = useState('');

  const loadStatus = async (isCancelled = () => false) => {
    try {
      const response = await api.get('/students');
      if (isCancelled()) return;
      setStudentCount(response.data.count ?? 0);
      setStatus('online');
    } catch (error) {
      if (isCancelled()) return;
      setStudentCount(null);
      setStatus('offline');
      setMessage(
        error.response?.data?.message ||
          'Could not reach the API. Make sure the backend is running on http://localhost:5000.',
      );
    }
  };

  // Check the backend once when the page loads.
  useEffect(() => {
    let cancelled = false;

    const runInitialCheck = async () => {
      await loadStatus(() => cancelled);
    };

    runInitialCheck();

    return () => {
      cancelled = true;
    };
  }, []);

  // Used by the "Check API connection" button.
  const checkBackend = () => {
    setStatus('checking');
    setMessage('');
    loadStatus();
  };

  return (
    <Container className="py-5">
      <Row className="justify-content-center">
        <Col lg={9}>
          <Card className="shadow-sm border-0 mb-4">
            <Card.Body className="p-4 p-md-5">
              <Badge bg="primary" className="mb-2">
                Part 1 &middot; Project Foundation
              </Badge>
              <h1 className="display-6 fw-bold mb-3">Student Record Management System</h1>
              <p className="lead text-secondary mb-4">
                A full-stack university lab project built with React, Vite, Bootstrap, Node.js,
                Express.js and MongoDB. The backend REST API is ready; the management dashboard will
                be built in Part 2.
              </p>
              <Button variant="primary" onClick={checkBackend} disabled={status === 'checking'}>
                Check API connection
              </Button>
            </Card.Body>
          </Card>

          <Card className="shadow-sm border-0 mb-4">
            <Card.Body className="p-4">
              <h2 className="h5 fw-semibold d-flex align-items-center gap-2">
                Backend status
                {status === 'checking' && (
                  <Badge bg="secondary" className="d-inline-flex align-items-center gap-1">
                    <Spinner animation="border" size="sm" /> Checking
                  </Badge>
                )}
                {status === 'online' && <Badge bg="success">Connected</Badge>}
                {status === 'offline' && <Badge bg="danger">Unavailable</Badge>}
              </h2>

              {status === 'online' && (
                <p className="mb-0 text-secondary">
                  API is reachable and MongoDB is connected.{' '}
                  <strong>
                    {studentCount} student record{studentCount === 1 ? '' : 's'}
                  </strong>{' '}
                  currently stored.
                </p>
              )}

              {status === 'offline' && (
                <Alert variant="danger" className="mb-0 mt-3">
                  {message}
                </Alert>
              )}
            </Card.Body>
          </Card>

          <Row className="g-3">
            <Col md={4}>
              <Card className="h-100 border-0 shadow-sm">
                <Card.Body>
                  <Card.Title className="h6 fw-semibold">Express REST API</Card.Title>
                  <Card.Text className="text-secondary small mb-0">
                    Six endpoints for creating, reading, updating, deleting and searching student
                    records.
                  </Card.Text>
                </Card.Body>
              </Card>
            </Col>
            <Col md={4}>
              <Card className="h-100 border-0 shadow-sm">
                <Card.Body>
                  <Card.Title className="h6 fw-semibold">MongoDB + Mongoose</Card.Title>
                  <Card.Text className="text-secondary small mb-0">
                    Student records are validated by a Mongoose schema and stored in MongoDB with a
                    unique roll number index.
                  </Card.Text>
                </Card.Body>
              </Card>
            </Col>
            <Col md={4}>
              <Card className="h-100 border-0 shadow-sm">
                <Card.Body>
                  <Card.Title className="h6 fw-semibold">React + Vite</Card.Title>
                  <Card.Text className="text-secondary small mb-0">
                    Bootstrap, React Router and Axios are configured and ready for the dashboard in
                    Part 2.
                  </Card.Text>
                </Card.Body>
              </Card>
            </Col>
          </Row>

          <p className="text-center text-secondary small mt-4 mb-0">
            Part 1 delivers the project foundation, database model and API. The dashboard and CRUD
            screens belong to Part 2.
          </p>
        </Col>
      </Row>
    </Container>
  );
}

export default Home;
