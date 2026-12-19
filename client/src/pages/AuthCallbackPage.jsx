import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ErrorState } from '../components/feedback/ErrorState.jsx';
import { LoadingState } from '../components/feedback/LoadingState.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card, CardBody } from '../components/ui/Card.jsx';
import { ROUTES } from '../constants/routes.js';
import { getRoleHomePath } from '../constants/roles.js';
import { useAuth } from '../hooks/useAuth.js';
import { AuthLayout } from '../layouts/AuthLayout.jsx';

export function AuthCallbackPage() {
  const { refreshAuth } = useAuth();
  const navigate = useNavigate();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;

    refreshAuth().then((user) => {
      if (!active) return;
      if (user) {
        navigate(getRoleHomePath(user), { replace: true });
      } else {
        setFailed(true);
      }
    });

    return () => {
      active = false;
    };
  }, [refreshAuth, navigate]);

  return (
    <AuthLayout>
      <Card>
        <CardBody>
          {failed ? (
            <div className="space-y-4">
              <ErrorState
                title="Could not establish session"
                description="The OAuth callback did not yield a valid refresh cookie."
              />
              <Button variant="ghost" onClick={() => navigate(ROUTES.LOGIN, { replace: true })}>
                Back to sign in
              </Button>
            </div>
          ) : (
            <LoadingState label="Completing sign in..." />
          )}
        </CardBody>
      </Card>
    </AuthLayout>
  );
}
