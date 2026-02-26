export interface Material {
  id: string;
  name: string;
  icon: string;
  color: string;
  description: string;
}

export interface Spell {
  id: string;
  name: string;
  chineseName: string;
  gesture: 'up-right' | 'arc' | 'circle' | 'lightning' | 'circle-down';
  pathData: string; // SVG path data for visual guide
  description: string;
  feedback: string;
}

export const MATERIALS: Material[] = [
  { id: 'phoenix-feather', name: '凤凰羽毛', icon: '🪶', color: '#ff4d4d', description: '极其稀有的核心材料，蕴含强大的生命力。' },
  { id: 'dragon-blood', name: '龙血', icon: '🩸', color: '#8b0000', description: '具有十二种用途，是强力药剂的基础。' },
  { id: 'mandrake-root', name: '曼德拉草根', icon: '🪴', color: '#556b2f', description: '能使被石化的人恢复原状。' },
  { id: 'unicorn-hair', name: '独角兽毛', icon: '🦄', color: '#e0ffff', description: '纯洁而忠诚的魔法媒介。' },
  { id: 'bezoar', name: '粪石', icon: '🪨', color: '#4a3728', description: '从山羊胃里取出的石头，能解大多数毒。' },
  { id: 'valerian-sprigs', name: '缬草枝', icon: '🌿', color: '#90ee90', description: '具有极强的镇静作用。' },
  { id: 'shrivelfig', name: '缩皱无花果', icon: '🫐', color: '#4b0082', description: '剥皮后会流出紫色的汁液。' },
  { id: 'lacewing-flies', name: '飞蛾', icon: '🦋', color: '#add8e6', description: '需要熬制二十一天的基础材料。' },
];

export const SPELLS: Spell[] = [
  { 
    id: 'wingardium-leviosa', 
    name: 'Wingardium Leviosa', 
    chineseName: '悬浮咒', 
    gesture: 'up-right', 
    pathData: 'M 150 300 L 150 100 L 350 100',
    description: '一抖一挥（先向上微跳，再向右平划）。',
    feedback: '羽毛飘落，坩埚中的材料缓缓浮现。'
  },
  { 
    id: 'expelliarmus', 
    name: 'Expelliarmus', 
    chineseName: '除你武器', 
    gesture: 'arc', 
    pathData: 'M 100 300 Q 200 50 300 300',
    description: '画一个向上的弧线，解除对手的武装。',
    feedback: '红色闪光！药剂瞬间沸腾。'
  },
  { 
    id: 'expecto-patronum', 
    name: 'Expecto Patronum', 
    chineseName: '呼神护卫', 
    gesture: 'circle', 
    pathData: 'M 200 200 m -100 0 a 100 100 0 1 0 200 0 a 100 100 0 1 0 -200 0',
    description: '快速画大圆圈（连续旋转）。',
    feedback: '银白色雾气弥漫，守护神的光芒照亮实验室。'
  },
  { 
    id: 'avada-kedavra', 
    name: 'Avada Kedavra', 
    chineseName: '索命咒', 
    gesture: 'lightning', 
    pathData: 'M 100 100 L 300 100 L 100 300 L 300 300',
    description: '画一个闪电形状（⚡）。',
    feedback: '绿光满溢，药剂变得深邃而黑暗。'
  },
  { 
    id: 'alohomora', 
    name: 'Alohomora', 
    chineseName: '开锁咒', 
    gesture: 'circle-down', 
    pathData: 'M 200 150 m -40 0 a 40 40 0 1 0 80 0 a 40 40 0 1 0 -80 0 M 200 190 L 200 350',
    description: '画一个小圆圈后向下拉。',
    feedback: '清脆的金属碎裂声，瓶塞自动弹开。'
  }
];
