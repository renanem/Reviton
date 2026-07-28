import type { ParametricDescriptor } from '@pascal-app/core'
import {
  MepPositionElevationField,
  MepRunHostingField,
  MepRunLevelField,
} from '../shared/mep-instance-fields'
import type { ElectricalDeviceNode } from './schema'

export const electricalDeviceParametrics: ParametricDescriptor<ElectricalDeviceNode> = {
  groups: [
    {
      label: 'Device',
      fields: [
        {
          key: 'deviceType',
          kind: 'enum',
          options: ['outlet', 'switch', 'light', 'junction-box', 'panel'],
          display: 'segmented',
        },
        {
          key: 'mounting',
          kind: 'enum',
          options: ['wall', 'ceiling', 'floor'],
        },
      ],
    },
    {
      label: 'MEP Instance',
      fields: [
        { key: 'levelId', kind: 'custom', component: MepRunLevelField },
        { key: 'hosting', kind: 'custom', component: MepRunHostingField },
        { key: 'elevation', kind: 'custom', component: MepPositionElevationField },
      ],
    },
  ],
}
