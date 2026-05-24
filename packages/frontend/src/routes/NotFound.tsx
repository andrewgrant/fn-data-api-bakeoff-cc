import { Link } from 'react-router-dom';

export function NotFound() {
  return (
    <div className="error-page">
      <h1>404</h1>
      <p>That island is undiscovered.</p>
      <Link to="/">Back to directory</Link>
    </div>
  );
}
