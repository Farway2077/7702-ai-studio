import { describe, expect, it } from 'vitest';
import { parseMarkdownBlocks } from './markdown';

describe('parseMarkdownBlocks', () => {
  it('parses headings, lists, blockquotes, hr, and fenced code blocks', () => {
    const md = [
      '# 标题',
      '',
      '一段 **加粗** 文本',
      '',
      '```ts',
      'const x = 1;',
      '```',
      '',
      '> 引用内容',
      '',
      '- 项目一',
      '- 项目二',
      '',
      '1. 第一步',
      '2. 第二步',
      '',
      '---',
    ].join('\n');

    const blocks = parseMarkdownBlocks(md);
    expect(blocks.map((b) => b.type)).toEqual([
      'heading',
      'paragraph',
      'code',
      'blockquote',
      'ul',
      'ol',
      'hr',
    ]);
    expect(blocks[2]).toEqual({ type: 'code', lang: 'ts', code: 'const x = 1;' });
  });

  it('handles unclosed fenced code blocks gracefully during streaming', () => {
    const blocks = parseMarkdownBlocks('```python\nprint("hi")');
    expect(blocks).toEqual([{ type: 'code', lang: 'python', code: 'print("hi")' }]);
  });

  it('parses GFM tables cleanly', () => {
    const md = [
      '| 模型 | 支持 |',
      '| --- | --- |',
      '| GPT-4o | 对话 |',
      '| DALL-E 3 | 生图 |',
    ].join('\n');

    expect(parseMarkdownBlocks(md)).toEqual([
      {
        type: 'table',
        headers: ['模型', '支持'],
        rows: [
          ['GPT-4o', '对话'],
          ['DALL-E 3', '生图'],
        ],
      },
    ]);
  });
});
