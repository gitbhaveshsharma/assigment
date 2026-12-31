"use client";

import { TableLoadingCaption, TableSkeletonRows } from "@/components/ui/table-skeleton";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useSessionActor } from "@/components/workspace/session-provider";
import { userRoles, type UserRole } from "@/lib/auth/roles";
import { executeGraphQL } from "@/lib/graphql/client";

type ManagedUser = {
  id: string;
  email: string;
  fullName: string | null;
  role: UserRole;
  isActive: boolean;
  deactivatedAt: string | null;
  createdAt: string;
};

const USERS_QUERY = `
  query ManagedUsers {
    users {
      id
      email
      fullName
      role
      isActive
      deactivatedAt
      createdAt
    }
  }
`;

const UPDATE_ROLE_MUTATION = `
  mutation UpdateUserRole($userId: String!, $role: String!) {
    updateUserRole(userId: $userId, role: $role) {
      id
      role
      updatedAt
    }
  }
`;

const SET_ACTIVE_MUTATION = `
  mutation SetUserActive($userId: String!, $isActive: Boolean!) {
    setUserActive(userId: $userId, isActive: $isActive) {
      id
      isActive
      deactivatedAt
      updatedAt
    }
  }
`;

export function UsersManager() {
  const actor = useSessionActor();
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await executeGraphQL<{ users: ManagedUser[] }>(USERS_QUERY);
      setUsers(result.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load users");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  async function changeRole(userId: string, role: string) {
    setBusyId(userId);
    try {
      await executeGraphQL(UPDATE_ROLE_MUTATION, { userId, role });
      toast.success("Role updated");
      await loadUsers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update role");
    } finally {
      setBusyId(null);
    }
  }

  async function toggleActive(user: ManagedUser) {
    const nextActive = !user.isActive;
    setBusyId(user.id);
    try {
      await executeGraphQL(SET_ACTIVE_MUTATION, { userId: user.id, isActive: nextActive });
      toast.success(nextActive ? "Account reactivated" : "Account deactivated");
      await loadUsers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update account status");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mt-6 space-y-4">
      {error && (
        <p role="alert" className="rounded-lg border border-error/30 bg-error/5 px-4 py-3 text-sm text-error">
          {error}
        </p>
      )}
      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full text-left text-sm">
          <caption className="p-4 text-left font-medium">
            {loading ? <TableLoadingCaption label="Loading users" /> : `${users.length} account(s)`}
          </caption>
          <thead className="bg-tint">
            <tr>
              {["Email", "Name", "Role", "Status", "Created", "Actions"].map((label) => (
                <th key={label} scope="col" className="whitespace-nowrap p-3">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading && users.length === 0 && <TableSkeletonRows columns={6} />}
            {users.map((user) => {
              const isSelf = actor?.id === user.id;
              const isBusy = busyId === user.id;
              return (
                <tr key={user.id} className="border-t border-border">
                  <td className="whitespace-nowrap p-3 font-medium">
                    {user.email}
                    {isSelf && <span className="ml-2 text-xs text-primary">(you)</span>}
                  </td>
                  <td className="whitespace-nowrap p-3">{user.fullName ?? "—"}</td>
                  <td className="whitespace-nowrap p-3">
                    <select
                      aria-label={`Role for ${user.email}`}
                      value={user.role}
                      disabled={isBusy || isSelf}
                      onChange={(event) => changeRole(user.id, event.target.value)}
                      className="rounded-md border border-border bg-background px-2 py-1 text-sm disabled:opacity-60"
                    >
                      {userRoles.map((role) => (
                        <option key={role} value={role}>
                          {role}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="whitespace-nowrap p-3">
                    <span
                      className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${
                        user.isActive ? "bg-tint text-primary" : "bg-error/10 text-error"
                      }`}
                    >
                      {user.isActive ? "Active" : "Deactivated"}
                    </span>
                  </td>
                  <td className="whitespace-nowrap p-3 text-xs">
                    {new Date(user.createdAt).toLocaleDateString()}
                  </td>
                  <td className="whitespace-nowrap p-3">
                    <button
                      type="button"
                      disabled={isBusy || isSelf}
                      onClick={() => toggleActive(user)}
                      className="rounded-md border border-border px-3 py-1 text-xs font-medium hover:bg-tint disabled:opacity-50"
                    >
                      {user.isActive ? "Deactivate" : "Reactivate"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
