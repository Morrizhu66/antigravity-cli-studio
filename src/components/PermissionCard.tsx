import React from 'react';
import { Confirmation } from '@/components/ai-elements/confirmation';
import { useStudio } from '@/store/StudioContext';
import type { AcpPermissionRequest } from '@/types/acp';

export const PermissionCard: React.FC<{ req: AcpPermissionRequest }> = ({ req }) => {
  const { resolvePermission } = useStudio();
  return (
    <Confirmation
      state="approval-requested"
      toolCall={req.toolCall}
      options={req.options}
      onSelect={(optionId) => void resolvePermission(req.requestId, optionId)}
    />
  );
};
