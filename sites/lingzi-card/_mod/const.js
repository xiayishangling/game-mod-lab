/* const.js —— 常量层：贴图路径、档位映射、版式百分比。数值来源 _产物_口径/版式与几何.md */
(function (APP) {
  "use strict";
  APP.C = {
    /* grade 2/3/4（cards.json 的 stars）→ 贴图档位 */
    TONE: { 2: "blue", 3: "purple", 4: "gold", 5: "gold" },   /* stars 5 的 3 张按金档出 */
    /* 手写大字：游戏自带三色，2 蓝 / 3 紫 / 4 金（源 _产物_卡框 的 soulessence_sign 贴图） */
    SIGN: { 2: "blue", 3: "purple", 4: "gold", 5: "gold" },
    SIGN_IMG: {
      blue: "_卡框_详情/logo_sign_blue.png",      /* ← frame_tex_gacha_soulessence_sign_3.png */
      purple: "_卡框_详情/logo_sign_purple.png",  /* ← frame_sprite_tex_gacha_soulessence_sign_4.png */
      gold: "_卡框_详情/logo_sign_gold.png"       /* ← frame_sprite_tex_gacha_soulessence_sign_5.png */
    },
    DEC: {
      blue: "_卡框_详情/tex_SoulEssence_frame_1_blue.png",
      purple: "_卡框_详情/tex_SoulEssence_frame_1_purple.png",
      gold: "_卡框_详情/tex_SoulEssence_frame_1_gold.png"
    },
    FRAME: "_卡框_详情/frame_1.png",
    /* 档位角件：游戏四张真图（源 20261210_UI反查基地/_产物_贴图导出/tex_SoulEssence_frame_frame{R,SR,SSR}.png）
       2 档 = frameR（蓝线）/ 3 档 = frameSR / 4 档 = frameSSR（金线） */
    CORNER_TONE: {
      blue: "_卡框_详情/corner_r.png",
      purple: "_卡框_详情/corner_sr.png",
      gold: "_卡框_详情/corner_ssr.png"
    },
    FRAME_DARK: "_卡框_详情/frame_1_dark.png",
    LOGO: function (n) { return "_卡框_详情/logo_sign" + n + ".png"; },
    CORNER: "_卡框_详情/ssr_frame.png",
    ART: function (id) { return "_cards_large/" + id + ".png"; },   /* serve.js 直供原画 */

    /* 版式（相对卡片盒 1200×697.4） */
    W: 1200, H: 697.4,
    PAD_B2: "translate3d(0,2.6%,-70px)",
    PAD_B1: "translate3d(0,1.8%,-35px)",
    DEC_BOX: [90.66, 3.84, 5.03, 92.33],
    SLOT_BOX: [2.832, 4.706, 87.256, 89.916],
    LOGO_BOX: [58.377, 69.804, 50.188, 48.235],
    TR_BOX: [21.788, -6.405, 81.142, 80.523],
    BL_BOX: [-2.479, 24.967, 81.217, 80.392]
  };
})(window.APP = window.APP || {});
