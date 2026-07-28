import type { ParametricDescriptor } from '@pascal-app/core'
import {
  MepPositionElevationField,
  MepRunHostingField,
  MepRunLevelField,
} from '../shared/mep-instance-fields'
import type { PipeTrapNode } from './schema'

export const pipeTrapParametrics: ParametricDescriptor<PipeTrapNode> = {
  groups: [
    {
      label: 'Trap',
      fields: [
        { key: 'diameter', kind: 'number', unit: 'in', min: 1.25, max: 4, step: 0.25 },
        { key: 'pipeMaterial', kind: 'enum', options: ['pvc', 'abs', 'cast-iron'] },
        { key: 'armLengthM', kind: 'number', unit: 'm', min: 0, max: 4, step: 0.05 },
      ],
    },
    {
      label: 'Placement',
      fields: [{ key: 'position', kind: 'vec3' }],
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
