import type { ParametricDescriptor } from '@pascal-app/core'
import {
  MepPathElevationField,
  MepRunHostingField,
  MepRunLevelField,
} from '../shared/mep-instance-fields'
import type { LinesetNode } from './schema'

export const linesetParametrics: ParametricDescriptor<LinesetNode> = {
  groups: [
    {
      label: 'Lines',
      fields: [
        {
          key: 'suctionDiameter',
          kind: 'number',
          unit: 'in',
          min: 0.25,
          max: 1.5,
          step: 0.125,
        },
        {
          key: 'liquidDiameter',
          kind: 'number',
          unit: 'in',
          min: 0.125,
          max: 0.75,
          step: 0.125,
        },
      ],
    },
    {
      label: 'Insulation',
      fields: [
        {
          key: 'insulated',
          kind: 'boolean',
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
