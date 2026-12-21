import { Container, Navbar } from 'react-bootstrap';
import { Link } from 'react-router-dom';

function AppNavbar() {
  return (
    <Navbar bg="dark" variant="dark" expand="sm">
      <Container>
        <Navbar.Brand as={Link} to="/" className="fw-semibold">
          Student Record Management System
        </Navbar.Brand>
        <span className="text-white-50 small d-none d-sm-inline">Part 1 &middot; Foundation</span>
      </Container>
    </Navbar>
  );
}

export default AppNavbar;
