import React from 'react';
import { SkizzenAtelierBuehne } from '../skizzenatelier/SkizzenAtelierBuehne';

export interface WorkbenchWhiteboardStageProps {
  onSendToChatReady?: () => void;
}

export const WorkbenchWhiteboardStage: React.FC<WorkbenchWhiteboardStageProps> = (props) => {
  return <SkizzenAtelierBuehne {...props} />;
};
