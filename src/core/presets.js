// 组件库预设（界面左侧"组件"面板 + 缩略图）
export const PRESETS = [
  { id: 'bx-rc', group: '元件盒', name: '阻容八格', code: 'BX-2x1x3-4x2', params: { labels: ['0R', '10R', '100R', '1k', '4k7', '10k', '47k', '100k'] } },
  { id: 'bx-hinge', group: '元件盒', name: '翻盖十格', code: 'BX-2x1x3-5x2.H', lid: { code: 'LD-2x1.H', color: '#F7D959' }, params: { labels: ['0R', '10R', '100R', '1k', '2k2', '4k7', '10k', '22k', '47k', '100k'] } },
  { id: 'bx-hinge-q', group: '元件盒', name: '翻盖四格', code: 'BX-1x1x3-2x2.H', lid: { code: 'LD-1x1.H', color: '#E8AFCF' } },
  { id: 'bx-q', group: '元件盒', name: '小四格', code: 'BX-1x1x3-2x2' },
  { id: 'bx-ic', group: '元件盒', name: 'IC 三格', code: 'BX-2x1x3-3x1', params: { tabDepth: 9 } },
  { id: 'bx-tray', group: '元件盒', name: '浅托盘', code: 'BX-2x1x2-3x2' },
  { id: 'bx-one', group: '元件盒', name: '单格盒', code: 'BX-1x1x3' },
  { id: 'bx-deep', group: '元件盒', name: '深盒', code: 'BX-2x1x6-2x1' },
  { id: 'ld', group: '盖子', name: '平顶盖', code: 'LD-2x1', params: { text: 'SMD' } },
  { id: 'ld-s', group: '盖子', name: '叠放盖', code: 'LD-2x1.S' },
  { id: 'tp8', group: '编带', name: '8mm 编带架', code: 'TP-2x2x2-8' },
  { id: 'tp12', group: '编带', name: '12mm 编带架', code: 'TP-1x2x3-12' },
  { id: 'bp', group: '底板', name: '底板', code: 'BP-5x4' },
  { id: 'bp-fit', group: '底板', name: '按抽屉补边', code: 'BP-F230x180' },
  { id: 'bp-skadis', group: '底板', name: '洞洞板层板', code: 'BP-3x2.K', view: { az: 125, el: 16 } },
  { id: 'cu', group: '定制', name: '定制凹槽', code: 'CU-2x1x3' },
];
