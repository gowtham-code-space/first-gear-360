import { Link } from 'react-router-dom';
import { Card, CardBody, CardHeader } from '../components/ui/Card.jsx';
import { ROUTES } from '../constants/routes.js';
import { AuthLayout } from '../layouts/AuthLayout.jsx';

export function UnauthorizedPage() {
  return (
    <AuthLayout>
      <Card>
        <CardHeader title="Access denied" description="Your role does not permit viewing this route." />
        <CardBody>
          <Link to={ROUTES.HOME} className="text-sm text-foreground underline">
            Return to workspace
          </Link>
        </CardBody>
      </Card>
    </AuthLayout>
  );
}
