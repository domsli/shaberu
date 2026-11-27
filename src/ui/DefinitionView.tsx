import { Text } from 'react-native';
import type { Definition } from '../engine';
import { common } from './theme';

export function DefinitionView({ definition }: { definition: Definition }) {
  if (definition.type === 'text') return <Text style={common.body}>{definition.text}</Text>;
  return null;
}
