import { Text } from 'react-native';
import { definitionText, type Definition } from '../engine';
import { MediaImage } from './MediaImage';
import { StructuredContentView } from './StructuredContent';
import { common } from './theme';

/** A full definition, with structured content and images. */
export function DefinitionView({ definition, dictionaryId }: { definition: Definition; dictionaryId: string }) {
  switch (definition.type) {
    case 'text':
      return <Text style={common.body}>{definition.text}</Text>;
    case 'structured-content':
      return <StructuredContentView content={definition.content} dictionaryId={dictionaryId} />;
    case 'image':
      return (
        <MediaImage
          dictionaryId={dictionaryId}
          path={definition.path}
          width={definition.width}
          height={definition.height}
          sizeUnits={definition.sizeUnits}
          alt={typeof definition.alt === 'string' ? definition.alt : undefined}
        />
      );
    default:
      return null;
  }
}

/** A one-line plain-text summary of a definition, for result lists. */
export function DefinitionSummary({ definition }: { definition: Definition }) {
  const text = definitionText(definition).replace(/\n+/g, '; ');
  if (!text) return null;
  return (
    <Text style={common.body} numberOfLines={2}>
      {text}
    </Text>
  );
}
