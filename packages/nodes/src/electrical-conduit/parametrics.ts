import type { ParametricDescriptor } from '@pascal-app/core'
import {
  MepPathElevationField,
  MepRunHostingField,
  MepRunLevelField,
} from '../shared/mep-instance-fields'
import type { ElectricalConduitNode } from './schema'

export const electricalConduitParametrics: ParametricDescriptor<ElectricalConduitNode> = {
  groups: [
    {
      label: 'Electrical',
      fields: [
        {
          key: 'system',
          kind: 'enum',
          options: ['power', 'lighting', 'data'],
          display: 'segmented',
        },
        {
          key: 'diameter',
          kind: 'number',
          unit: 'in',
          min: 0.5,
          max: 4,
          step: 0.25,
        },
      ],
    },
    {
      label: 'Construction',
      fields: [
        {
          key: 'conduitMaterial',
          kind: 'enum',
          options: ['emt', 'pvc', 'flex'],
        },
      ],
    },
    {
      label: 'MEP Instance',
      fields: [
        { key: 'levelId', kind: 'custom', component: MepRunLevelField },
        { key: 'hosting', kind: 'custom', component: MepRunHostingField },
        { key: 'elevation', kind: 'custom', component: MepPathElevationField },
      ],
    },
  ],
}
