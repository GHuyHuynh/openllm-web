import { useMemo, useState, type ReactNode } from 'react';
import { DataStreamContext } from '@/hooks/use-data-stream';
import type { DataUIPart } from 'ai';
import type { CustomUIDataTypes } from '@/lib/types';

export function DataStreamProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [dataStream, setDataStream] = useState<DataUIPart<CustomUIDataTypes>[]>(
    []
  );

  const value = useMemo(() => ({ dataStream, setDataStream }), [dataStream]);

  return (
    <DataStreamContext.Provider value={value}>
      {children}
    </DataStreamContext.Provider>
  );
}
