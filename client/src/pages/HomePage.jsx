import { useCallback, useEffect, useState } from 'react';
import { LogOut, RefreshCw, Shield, Trash2 } from 'lucide-react';
import { authApi } from '../api/auth.api.js';
import { healthApi } from '../api/health.api.js';
import { EmptyState } from '../components/feedback/EmptyState.jsx';
import { ErrorState } from '../components/feedback/ErrorState.jsx';
import { SkeletonTable } from '../components/feedback/Skeleton.jsx';
import { StatusBadge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card, CardBody, CardHeader } from '../components/ui/Card.jsx';
import { useAuth } from '../hooks/useAuth.js';
import { MinimalLayout } from '../layouts/MinimalLayout.jsx';
import { formatIST } from '../utils/format.js';

export function HomePage() {
  const { user, logout } = useAuth();
  const [sessions, setSessions] = useState([]);
  const [sessionsState, setSessionsState] = useState('loading');
  const [sessionsError, setSessionsError] = useState(null);
  const [readiness, setReadiness] = useState(null);

  const loadData = useCallback(async () => {
    setSessionsState('loading');
    setSessionsError(null);
    try {
      const [sessionList, healthReport] = await Promise.all([
        authApi.listSessions(),
        healthApi.getReadiness(),
      ]);
      setSessions(sessionList);
      setReadiness(healthReport);
      setSessionsState('ready');
    } catch (error) {
      setSessionsError(error?.response?.data?.message || error.message);
      setSessionsState('error');
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRevoke = async (sessionId) => {
    await authApi.revokeSession(sessionId);
    await loadData();
  };

  return (
    <MinimalLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-6">
          <div>
            <p className="text-xs uppercase tracking-widest text-muted-foreground">
              Day 0 Starter Foundation
            </p>
            <h1 className="mt-1 font-headings text-3xl font-bold text-foreground">
              Authenticated Workspace
            </h1>
          </div>

          <div className="flex items-center gap-3">
            <StatusBadge status="completed" label={user?.role || 'USER'} />
            <Button variant="ghost" onClick={logout}>
              <LogOut className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
              <span>Sign out</span>
            </Button>
          </div>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          <Card>
            <CardHeader title="Current account" />
            <CardBody className="space-y-3 text-sm">
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">Email</span>
                <span className="font-mono text-foreground">{user?.email}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">Name</span>
                <span className="text-foreground">{user?.name || '—'}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground">User ID</span>
                <span className="font-mono text-xs text-muted-foreground">{user?.id}</span>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Infrastructure readiness"
              actions={
                <Button variant="ghost" size="sm" onClick={loadData}>
                  <RefreshCw className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
                  <span>Refresh</span>
                </Button>
              }
            />
            <CardBody className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">MySQL</span>
                <StatusBadge
                  status={readiness?.data?.checks?.database?.status === 'up' ? 'completed' : 'failed'}
                  label={readiness?.data?.checks?.database?.status || 'unknown'}
                />
              </div>
            </CardBody>
          </Card>
        </div>

        <Card>
          <CardHeader
            title="Active refresh sessions"
            description="Server-tracked HttpOnly refresh token families."
          />
          <CardBody>
            {sessionsState === 'loading' ? (
              <SkeletonTable rows={3} columns={4} />
            ) : sessionsState === 'error' ? (
              <ErrorState
                title="Could not load active sessions"
                description={sessionsError}
                onRetry={loadData}
              />
            ) : sessions.length === 0 ? (
              <EmptyState
                icon={Shield}
                title="No active sessions"
                description="Sign in again to register a refresh token session."
              />
            ) : (
              <div className="overflow-x-auto rounded-md border border-border">
                <table className="w-full text-left">
                  <thead className="bg-surface-raised font-mono text-xs uppercase tracking-widest text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5">Session ID</th>
                      <th className="px-4 py-2.5">IP</th>
                      <th className="px-4 py-2.5">Created</th>
                      <th className="px-4 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sessions.map((session) => (
                      <tr
                        key={session.id}
                        className="border-t border-border bg-surface text-sm transition-colors duration-150 hover:bg-surface-raised"
                      >
                        <td className="px-4 py-3 font-mono text-xs text-foreground">
                          {session.id}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                          {session.ipAddress || '—'}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums text-muted-foreground">
                          {formatIST(session.createdAt)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleRevoke(session.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                            <span>Revoke</span>
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </MinimalLayout>
  );
}
