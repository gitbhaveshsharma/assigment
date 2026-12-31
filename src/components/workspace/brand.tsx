"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { cacheExchange, createClient, fetchExchange, gql } from "urql";
import { z } from "zod";

const nameResult = z.object({ workspaceName: z.string().min(1).max(100) });
const workspaceQuery = gql`query WorkspaceName { workspaceName }`;

export function WorkspaceBrand() {
  const [name, setName] = useState("Sales Order Workspace");

  useEffect(() => {
    let mounted = true;
    const client = createClient({ url: "/api/graphql", exchanges: [cacheExchange, fetchExchange] });
    void client.query<unknown>(workspaceQuery, {}).toPromise().then((result) => {
      const parsed = nameResult.safeParse(result.data);
      if (mounted && parsed.success) setName(parsed.data.workspaceName);
    });
    return () => { mounted = false; };
  }, []);

  return (
    <Link href="/" className="flex items-center gap-3 font-semibold">
      <span aria-hidden="true" className="grid size-9 place-items-center rounded-lg bg-primary text-surface">S</span>
      <span>{name}</span>
    </Link>
  );
}
