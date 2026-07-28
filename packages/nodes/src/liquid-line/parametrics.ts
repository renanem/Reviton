import type { ParametricDescriptor } from '@pascal-app/core'
import {
  MepPathElevationField,
  MepRunHostingField,
  MepRunLevelField,
} from '../shared/mep-instance-fields'
import type { LiquidLineNode } from './schema'

export const liquidLineParametrics: ParametricDescriptor<LiquidLineNode> = {
  groups: [
    {
      label: 'Line',
      fields: [
        {
          key: 'diameter',
          kind: 'number',
          unit: 'in',
          min: 0.125,
          max: 0.75,
          step: 0.125,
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
