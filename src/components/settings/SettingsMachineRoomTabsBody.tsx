import { SettingsAiRoleAssignmentsCard } from './SettingsAiRoleAssignmentsCard';
import React from 'react';
import {
  SettingsCloudEnginesSection,
  type SettingsCloudEnginesSectionProps,
} from './SettingsCloudEnginesSection';
import {
  SettingsLocalEnginesSection,
  type SettingsLocalEnginesSectionProps,
} from './SettingsLocalEnginesSection';
import { SettingsBehaviorTab } from './SettingsBehaviorTab';
import {
  SettingsModulesAndLanguageCard,
  type SettingsModulesAndLanguageCardProps,
} from './SettingsModulesAndLanguageCard';
import {
  SettingsCloudSyncSection,
  type SettingsCloudSyncSectionProps,
} from './SettingsCloudSyncSection';
import {
  SettingsDataVaultSection,
  type SettingsDataVaultSectionProps,
} from './SettingsDataVaultSection';
import {
  SettingsEnginesOverviewHeader,
  SettingsLocalSetupGuideCard,
} from './SettingsEnginesOverviewHeader';
import type { SettingsTabId } from './SettingsSegmentedTabs';
import type { AppSettings, CloudProvidersHealth, EngineProfile } from '../../types/chat';
import type { DefaultAiConfig } from '../../constants/defaultAi';
import type { VisionTargetConfig } from '../../constants/visionRouter';
import type { EnabledModulesState } from '../../modules/moduleRegistry';

export interface SettingsMachineRoomController {
  activeTab: SettingsTabId;
  profiles: EngineProfile[];
  activeProfile: EngineProfile;
  settings: AppSettings;
  defaultAi: DefaultAiConfig | null;
  cloudHealth: CloudProvidersHealth;
  visionTarget: VisionTargetConfig;
  enabledModules: EnabledModulesState;
  hebammeActiveSpot: string | null;
  copiedCmd: string | null;
  onSelectProfile: (profileId: string) => void;
  onSetDefaultAi: (providerId: string, modelId: string) => void;
  onClearDefaultAi: () => void;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onUpdateVisionTarget: (provider: string, model: string) => void;
  onCopyCommand: (cmd: string) => void;
  renderModelDefaultsEditor: (inputIdPrefix: string, attachRef: boolean) => React.ReactNode;
  cloudEnginesProps: SettingsCloudEnginesSectionProps;
  localEnginesProps: SettingsLocalEnginesSectionProps;
  modulesCardProps: SettingsModulesAndLanguageCardProps;
  cloudSyncProps: SettingsCloudSyncSectionProps;
  dataVaultProps: SettingsDataVaultSectionProps;
}

export interface SettingsMachineRoomTabsBodyProps {
  controller: SettingsMachineRoomController;
}

export const SettingsMachineRoomTabsBody: React.FC<SettingsMachineRoomTabsBodyProps> = ({
  controller,
}) => {
  const { activeTab, activeProfile } = controller;

  return (
    <>
      {activeTab === 'engines' && (
        <div data-hebamme-spot="set-engines-overview" className="rounded-2xl p-1 -m-1 space-y-5">
          <SettingsEnginesOverviewHeader
            profiles={controller.profiles}
            activeProfile={activeProfile}
            settings={controller.settings}
            defaultAi={controller.defaultAi}
            onSelectProfile={controller.onSelectProfile}
            onSetDefaultAi={controller.onSetDefaultAi}
            onClearDefaultAi={controller.onClearDefaultAi}
          />

          {activeProfile.provider === 'gemini' ? (
            <SettingsCloudEnginesSection {...controller.cloudEnginesProps} />
          ) : (
            <SettingsLocalEnginesSection {...controller.localEnginesProps} />
          )}

          <SettingsAiRoleAssignmentsCard
            settings={controller.settings}
            onUpdateSettings={controller.onUpdateSettings}
            profiles={controller.profiles}
            cloudHealth={controller.cloudHealth}
            visionTarget={controller.visionTarget}
            onUpdateVisionTarget={controller.onUpdateVisionTarget}
            enabledModules={controller.enabledModules}
            activeProfile={activeProfile}
            renderModelDefaultsEditor={controller.renderModelDefaultsEditor}
          />
          <SettingsLocalSetupGuideCard
            hebammeActiveSpot={controller.hebammeActiveSpot}
            copiedCmd={controller.copiedCmd}
            onCopyCommand={controller.onCopyCommand}
          />
        </div>
      )}

      {activeTab === 'behavior' && (
        <div data-hebamme-spot="set-behavior-overview" className="rounded-2xl p-1 -m-1">
          <SettingsBehaviorTab
            settings={controller.settings}
            onUpdateSettings={controller.onUpdateSettings}
            profiles={controller.profiles}
            cloudHealth={controller.cloudHealth}
            visionTarget={controller.visionTarget}
            onUpdateVisionTarget={controller.onUpdateVisionTarget}
            enabledModules={controller.enabledModules}
            activeProfile={activeProfile}
            renderModelDefaultsEditor={controller.renderModelDefaultsEditor}
          />
        </div>
      )}

      {activeTab === 'data' && (
        <div data-hebamme-spot="set-data-overview" className="space-y-5 rounded-2xl p-1 -m-1">
          <SettingsModulesAndLanguageCard {...controller.modulesCardProps} />
          <SettingsCloudSyncSection {...controller.cloudSyncProps} />
          <SettingsDataVaultSection {...controller.dataVaultProps} />
        </div>
      )}
    </>
  );
};
