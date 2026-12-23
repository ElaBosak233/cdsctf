import {
  createLoader,
  createParser,
  createSerializer,
  type ParserMap,
  parseAsString,
} from "nuqs";
import { useCallback, useMemo } from "react";
import { useLocation, useSearchParams } from "react-router";

// Both pages use "page" and "size". Read the router's committed URL so that
// a pending or blocked Back navigation can't change the outgoing page.
function usePlaygroundParams<P extends ParserMap>(schema: P) {
  const { state } = useLocation();
  const [search, setSearch] = useSearchParams();
  const params = useMemo(() => createLoader(schema)(search), [schema, search]);
  const serialize = useMemo(() => createSerializer(schema), [schema]);
  const update = useCallback(
    (values: Parameters<typeof serialize>[1]) =>
      setSearch(serialize(search, values), {
        replace: true,
        preventScrollReset: true,
        state,
      }),
    [search, serialize, setSearch, state]
  );
  return [params, update] as const;
}

const positiveInteger = createParser({
  parse: (raw) => {
    const value = Number(raw);
    return /^\d+$/.test(raw) && Number.isSafeInteger(value) && value > 0
      ? value
      : null;
  },
  serialize: String,
});

const filters = {
  title: parseAsString.withDefault(""),
  tag: parseAsString.withDefault(""),
  category: parseAsString.withDefault("all"),
  page: positiveInteger.withDefault(1),
  size: positiveInteger.withDefault(20),
};

const reading = {
  display: parseAsString.withDefault("description"),
  writeup_view: parseAsString.withDefault("list"),
  note_id: positiveInteger,
  page: positiveInteger.withDefault(1),
  size: positiveInteger.withDefault(10),
};

export function usePlaygroundFilters() {
  return usePlaygroundParams(filters);
}

export function useReadingParams() {
  return usePlaygroundParams(reading);
}
