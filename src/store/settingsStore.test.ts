import { describe, expect, it } from 'vitest';
import { migrateGenerationSettings } from './settingsStore';

describe('generation settings migration', () => {
  it('migrates the shared legacy model into separate workflow models', () => {
    const migrated = migrateGenerationSettings({
      relayId: 'relay-1',
      model: 'legacy-model',
      resolution: '1920x1080',
      aspectRatio: '16:9',
      imageCount: 3,
    });

    expect(migrated).toMatchObject({
      relayId: 'relay-1',
      chatModel: 'legacy-model',
      imageModel: 'legacy-model',
      videoModel: '',
      resolution: '1920x1080',
      aspectRatio: '16:9',
      imageCount: 3,
      imageQuality: 'auto',
      imageStyle: 'vivid',
    });
  });

  it('repairs invalid persisted values', () => {
    const migrated = migrateGenerationSettings({
      imageCount: 99,
      resolution: 'not-a-size',
      aspectRatio: '',
      imageQuality: 'ultra',
    });

    expect(migrated.imageCount).toBe(4);
    expect(migrated.resolution).toBe('1024x1024');
    expect(migrated.aspectRatio).toBe('1:1');
    expect(migrated.imageQuality).toBe('auto');
  });
});
