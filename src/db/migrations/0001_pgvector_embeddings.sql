-- Enable pgvector in Supabase extensions schema
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

-- Catalog-level embeddings for unique (product, category) pairs.
-- Avoids redundantly embedding 50,000+ duplicate order rows.
CREATE TABLE IF NOT EXISTS public.product_embeddings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  product text NOT NULL,
  category text NOT NULL,
  embedding extensions.vector(384) NOT NULL,
  model text NOT NULL DEFAULT 'intfloat/multilingual-e5-small',
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT product_embeddings_unique UNIQUE (product, category)
);

CREATE INDEX IF NOT EXISTS product_embeddings_hnsw_idx
  ON public.product_embeddings
  USING hnsw (embedding extensions.vector_cosine_ops);

-- Enforce the same Data API restrictions as all other public tables.
ALTER TABLE public.product_embeddings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.product_embeddings FROM PUBLIC, anon, authenticated;
