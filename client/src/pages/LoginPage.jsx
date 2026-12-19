import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { healthApi } from '../api/health.api.js';
import { ErrorState } from '../components/feedback/ErrorState.jsx';
import { StatusBadge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card, CardBody, CardHeader } from '../components/ui/Card.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { AuthLayout } from '../layouts/AuthLayout.jsx';

export function LoginPage() {
  const { loginWithGoogle } = useAuth();
  const [searchParams] = useSearchParams();
  const oauthError = searchParams.get('error');
  const [apiStatus, setApiStatus] = useState('checking');

  useEffect(() => {
    let active = true;
    healthApi
      .getLiveness()
      .then(() => {
        if (active) setApiStatus('up');
      })
      .catch(() => {
        if (active) setApiStatus('down');
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <AuthLayout>
      <Card>
        <CardHeader
          title="Sign in"
          description="Authenticate with your Google Workspace account to continue."
          actions={
            apiStatus === 'up' ? (
              <StatusBadge status="completed" label="API online" />
            ) : apiStatus === 'down' ? (
              <StatusBadge status="failed" label="API offline" />
            ) : (
              <StatusBadge status="queued" label="Checking" />
            )
          }
        />
        <CardBody className="space-y-5">
          {oauthError ? (
            <ErrorState
              title="Google sign-in did not complete"
              description="Retry Google authentication or verify OAuth credentials in the server environment."
            />
          ) : null}

          <div className="rounded-md border border-border bg-input p-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary/15 text-primary">
                <ShieldCheck className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-medium text-foreground">Session security</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Access tokens remain in memory. Refresh tokens rotate automatically via HttpOnly cookies.
                </p>
              </div>
            </div>
          </div>

          <Button onClick={loginWithGoogle} size="lg" className="w-full">
            <KeyRound className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
            <span>Continue with Google</span>
          </Button>
        </CardBody>
      </Card>
    </AuthLayout>
  );
}
