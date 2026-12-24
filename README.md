# 圣诞树

一棵会发光的粒子圣诞树。挂上你的照片和视频，点一下树身散开成烟花，点一下树顶的星星洒下金粉

> 本项目基于 MIT 开源的 [Octy-10/xmas](https://github.com/Octy-10/xmas)（上游在线体验：https://xmas.heyoct.com），在其基础上调整了交互与界面。

## 功能

- WebGL 粒子光雕树，点一下树身散开成一朵定格的烟花，再点一下聚回；点树顶的星洒下金粉，拖动旋转、滚轮或双指缩放
- 照片和视频挂成拍立得卡片，卡片下面可以写一行字；照片已放在 `src/photos/seed/` 里（1000px JPEG），构建时以 data URL 直接内嵌进页面，不再提供添加入口
- 片头：粒子聚成树后停在微光里，标题和祝福语在画面中间写出来，再滑回左上，树随之点亮；点一下屏幕跳过
- 底部工具栏：手势；右下角圆形按钮直接切换全屏
- 祝福语显示在标题下面（之前写好的会从本地存储读出来），不再提供修改入口
- 配色与背景固定为「极昼」+「雪景」
- 音乐：默认是八音盒编配的公有领域圣诞曲，现场合成；右上角的音符按钮点一下静音，再点一下播放
- 音效与八音盒同调：星星洒金粉、散开聚合的风声、拿起放下卡片的相纸声，不开音乐也能听到
- 手势操作：握拳聚合、张开散开、捏住拿起照片（摄像头画面只在本机处理，识别在后台线程里跑，不拖慢画面）

## 目录

- `src/index.html`：页面结构，`<!-- build:… -->` 处由构建脚本填入样式、脚本与资源
- `src/main.js`：入口，注册 `<xmas-tree>`
- `src/scene/`：画面。`layout.js` 定尺寸与位置，`stage.js` 管镜头、散开聚合与照片挂在哪，`renderer.js` 把一帧画出来，`themes.js` 是主题与材质，`particles.js`、`sprays.js`、`decor.js`、`toys.js` 生成光点、枝叶、礼物与玩偶，`shells.js` 每帧排好烟花，`noise.js` 是噪声的查表
- `src/shaders/`：着色器，用 `#include <名字>` 引用别的片段，由 `src/scene/shaders.js` 拼装。背景场景各占一个 `scene-*.glsl`
- `src/photos/`：拍立得的画法、本地存储、视频播放与照片增删；`seed/` 里放内置照片，构建时打进页面挂上树
- `src/sound/`：八音盒曲谱、合成音色与播放控制
- `src/ui/`：按钮、拖放、键盘、指针与提示文案
- `src/hand/`：手势识别与它用到的 wasm、模型
- `src/styles/`、`src/fonts/`：样式与字体
- `src/vendor/`：MediaPipe 与 LZMA 解压
- `src/runtime.js`：祝福语、分享文件、分享链接、按链接或内嵌数据读取礼物，先于主脚本运行
- `src/diagnose.js`：诊断面板，打开 10 秒后在顶部显示浏览器内核、特性支持与报错，用来排查微信等内置浏览器的兼容问题
- `src/_headers`：`assets/` 下的文件名带内容哈希，缓存一年
- `scripts/build.mjs`：用 esbuild 由 `src/` 生成 `public/`（不进 git）
  - `index.html`：网页版，首屏约 0.3 MB。字体按字分片下载，手势的 wasm 与模型（约 8 MB）点开手势时才下载
  - `offline.html`：完整单文件，网页版的「分享文件」以它为底打包
  - `diagnose.html`：网页版加诊断面板
- `functions/api/share.js`：`POST /api/share`，收下礼物存进 R2，返回编号
- `functions/api/share/[id].js`：`GET /api/share/<编号>`，取回礼物
- `lib/gift.js`：礼物的大小上限（30 MB）、条数上限（30）与字段校验
- `server/server.mjs`：在自己的服务器上跑上面两个接口，与 Cloudflare 共用同一份处理函数，礼物存在本地磁盘
- `server/nginx.conf`：自己服务器上的 nginx 站点配置：静态文件、缓存、限流、转发接口
- `scripts/deploy-server.sh`：部署到自己的服务器

## 命令

- `npm install`：安装 esbuild 与 wrangler
- `npm run build`：生成 `public/`
- `npm run dev`：构建并本机运行，R2 用本地模拟，http://localhost:8788
- `npm run deploy`：部署到 Cloudflare Pages
- `npm run serve`：只跑分享接口，http://localhost:8787
- `npm run deploy:server`：部署到自己的服务器

## 部署到自己的服务器

xmas.heyoct.com 部署在首尔的服务器上，国内访问比 Cloudflare 免费版快得多。服务器上需要 docker、nginx 和 HTTPS 证书，登录账号能免密 sudo

```
XMAS_HOST=用户@服务器 npm run deploy:server
```

脚本会构建并把页面与接口代码传到 `/srv/xmas/releases/<时间>`，切换 `/srv/xmas/current` 到新版本，起一个只听本机 8787 端口的 `node:22-alpine` 容器跑 `server/server.mjs`，并装一条每天清理 30 天前礼物的定时任务。礼物存在 `/srv/xmas/data/shares/<编号>.json`，发现违规内容按编号删除即可

首次部署后，把 `server/nginx.conf` 里的域名和证书路径改成自己的，放进 nginx：

```
sudo cp server/nginx.conf /etc/nginx/sites-available/xmas
sudo ln -s /etc/nginx/sites-available/xmas /etc/nginx/sites-enabled/xmas
sudo nginx -t && sudo systemctl reload nginx
```

最后把域名的 A 记录指向服务器

## 部署到自己的 Cloudflare

先在 Cloudflare 后台开通 R2，然后：

```
npx wrangler login
npx wrangler r2 bucket create xmas-gifts
npx wrangler r2 bucket lifecycle add xmas-gifts expire-shares shares/ --expire-days 30 --force
npx wrangler pages project create xmas --production-branch main
npm run deploy
```

再到 Workers & Pages → xmas → Custom domains 绑定自己的域名

上线后建议：

- 在域名的 Security → WAF → Rate limiting rules 加一条：路径等于 `/api/share` 且方法为 POST 时，同一 IP 每 10 分钟最多 20 次，防止被刷存储
- 访客上传的内容存在你的账号下，发现违规内容在 R2 的 `xmas-gifts` 桶里按编号删除 `shares/<编号>.json`

## 部署到 GitHub Pages

仓库带了 `.github/workflows/pages.yml`：推送到 `main` 后自动构建并把 `public/` 发布到 GitHub Pages（Settings → Pages → Source 为 GitHub Actions 即可，或首次推送后手动在后台把 Source 设为 GitHub Actions）。

Pages 只能托管静态页面：页面本身和「分享文件」（离线 HTML）都能用，但「分享链接」需要 Cloudflare Functions 或自建服务器（见上文两节），在 Pages 上不可用。

## 第三方资源

页面用到以下资源，各自沿用原许可：

- [MediaPipe Tasks Vision](https://github.com/google-ai-edge/mediapipe) 的 wasm 与 Hand Landmarker 模型：Apache License 2.0
- [Long Cang](https://fonts.google.com/specimen/Long+Cang)、[Pinyon Script](https://fonts.google.com/specimen/Pinyon+Script)、[Archivo](https://fonts.google.com/specimen/Archivo)、[Noto Sans SC](https://fonts.google.com/noto/specimen/Noto+Sans+SC)（子集）：SIL Open Font License 1.1

其余代码以 MIT 许可开源，见 [LICENSE](LICENSE)
