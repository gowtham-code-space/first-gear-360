import { Link } from 'react-router-dom';
import { Card, CardBody, CardHeader } from '../components/ui/Card.jsx';
import { ROUTES } from '../constants/routes.js';
import { AuthLayout } from '../layouts/AuthLayout.jsx';

export function NotFoundPage() {
  return (
    <AuthLayout>
      <Card>
        <CardHeader title="Page not found" description="The requested route does not exist." />
        <CardBody>
          <Link to={ROUTES.HOME} className="text-sm text-foreground underline">
            Return to home
          </Link>
        </CardBody>
      </Card>
    </AuthLayout>
  );
}
