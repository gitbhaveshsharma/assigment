-- Switch catalog embeddings from Hugging Face E5 (384-dim) to Google Gemini gemini-embedding-001 (768-dim)
DROP INDEX IF EXISTS public.product_embeddings_hnsw_idx;
TRUNCATE TABLE public.product_embeddings;

ALTER TABLE public.product_embeddings
  ALTER COLUMN embedding TYPE extensions.vector(768),
  ALTER COLUMN model SET DEFAULT 'gemini-embedding-001';

CREATE INDEX IF NOT EXISTS product_embeddings_hnsw_idx
  ON public.product_embeddings
  USING hnsw (embedding extensions.vector_cosine_ops);
