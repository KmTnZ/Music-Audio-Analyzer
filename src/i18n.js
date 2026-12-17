(()=>{'use strict';
const KEY='music-analyzer.locale.v1';
const pairs=[
['外观主题','Appearance'],['自动跟随系统，也可手动选择浅色或深色。','Follow the system, or choose light or dark manually.'],['跟随系统','System'],['浅色','Light'],['深色','Dark'],
['启用多曲比较','Enable Multi-track Comparison'],
['显示逐段风格画像','Show Segment Style Profiles'],['显示每个已检测区间的声学风格画像；默认关闭，不影响分析与数据导出。','Show acoustic style profiles for each detected section; off by default and does not affect analysis or data export.'],
['显示多曲比较工作区；默认关闭，不影响单曲分析。','Show the multi-track comparison workspace; off by default and does not affect single-track analysis.'],
['显示分析边界','Show Analysis Notes'],
['显示分析说明和 TXT 报告下载区域；默认关闭。','Show analysis notes and the TXT report download area; off by default.'],

['全曲主节奏兜底','Main groove fallback'],
['主节奏段候选','Main groove candidate'],
['Intro → Build-up 转场候选','Intro → Build-up transition candidate'],
['Intro 候选','Intro candidate'],
['Outro 候选','Outro candidate'],
['Drop / 上下文确认的低频进入','Drop / context-confirmed low-end entry'],
['Breakdown 候选','Breakdown candidate'],
['Drop / 低频主导的高能量候选','Drop / bass-led high-energy candidate'],
['Build-up 候选','Build-up candidate'],
['能量释放 / 转场候选','Energy release / transition candidate'],
['High Energy 候选','High Energy candidate'],
['Build-up → Drop 转场候选','Build-up → Drop transition candidate'],
['Drop 内部频谱 / 音色切换候选','Drop internal spectral / timbral switch candidate'],
['Drop A / B 对比切换候选','Drop A / B contrast switch candidate'],
['全曲兜底 · 结构不可用','Full-track fallback · structure unavailable'],
['全曲兜底 · 无可用分段边界','Full-track fallback · no section boundaries'],
['全曲兜底 · 结构分析异常','Full-track fallback · structure error'],
['全曲兜底 · 分析引擎不可用','Full-track fallback · engine unavailable'],
['相对对比度','relative contrast'],
['预释放','tease'],
['撤回','cut'],
['真实 Drop','real Drop'],
['事件候选','Event candidate'],
['DeepSeek API 密钥','DeepSeek API Key'],
['05 / 分段流派 AI','05 / SEGMENT GENRE AI'],
['低频','Low'],
['中频','Mid'],
['高频','High'],
['工作台','Workspace'],
['来源','SOURCE'],
['本地音频库','LOCAL AUDIO COLLECTION'],
['音频库','Audio Library'],
['测量指标','MEASUREMENTS'],
['节奏估计','Tempo estimate'],
['BPM 估计','BPM estimate'],
['时长','Duration'],
['秒','seconds'],
['归一化','normalized'],
['工作台偏好','WORKSPACE PREFERENCES'],
['比较','COMPARISON'],
['本地模型','LOCAL MODEL'],
['开发者 AI 解读','DEVELOPER AI INTERPRETATION'],
['关于分析','ABOUT THE ANALYSIS'],
['英语 (En)','English (En)'],
['英语','English'],
['简体中文 (Zh)','Simplified Chinese (Zh)'],
['TXT 报告','TXT 报告'],
['API 密钥','API Key'],
['API 密钥','API Key'],
['本地优先 · 无需构建步骤 · 无需付费托管','Local-first · No build step · No paid hosting required'],
['本地音频智能工作区','Local audio intelligence workspace'],
['内部频谱 / 音色切换候选','Internal spectral / timbral switch candidate'],
['持续处于高能量区间','Sustained high-energy section'],
['低 / 中 / 高频比例出现联合变化','Low, mid, and high frequency proportions change together'],
['转场候选','Transition candidate'],
['前段呈持续上升或铺垫特征','The preceding section shows a sustained rise or build-up'],
['后段出现低频主导的高能量状态','The following section enters a bass-led, high-energy state'],
['对比切换候选','Contrast switch candidate'],
['切换前后都呈高能量段落特征','Both sides of the switch show high-energy characteristics'],
['低频与高频比例出现明显对比','Bass and high-frequency proportions show a clear contrast'],
['音乐模型运行库未能完整加载：缺少 TensorFlow.js、Essentia WASM Module、EssentiaModel 或 400 类标签表','The music model runtime did not load completely: TensorFlow.js, Essentia WASM Module, EssentiaModel, or the 400-class label map is missing'],
['正在加载浏览器端推理运行库…','Loading the browser inference runtime…'],
['正在初始化 Essentia WebAssembly…','Initializing Essentia WebAssembly…'],
['正在下载并加载 Discogs-EffNet 400 类模型（首次约 45.5 MB）…','Downloading and loading the 400-class Discogs-EffNet model (about 45.5 MB on first use)…'],
['模型没有返回有效的 400 类预测结果','The model returned no valid 400-class predictions'],
['片段过短，无法提取可靠的音乐特征','The segment is too short to extract reliable musical features'],
['正在提取音乐频谱特征…','Extracting musical spectral features…'],
['片段可用音频帧不足','The segment does not contain enough usable audio frames'],
['最低置信阈值','Minimum Confidence Threshold'],
['越高越保守，减少误报','Higher values are more conservative and reduce false positives'],
['攻击能量门槛','Attack Energy Threshold'],
['短暂释放需要达到的 RMS 倍率','Minimum RMS multiplier for a brief release'],
['攻击起音门槛','Attack Onset Threshold'],
['越高越不容易把普通变化当作假释放','Higher values make ordinary changes less likely to be treated as fakeouts'],
['撤回 RMS 上限','Retraction RMS Ceiling'],
['越低要求假释放后能量下降越明显','Lower values require a more pronounced energy drop after a fakeout'],
['撤回低频上限','Retraction Bass Ceiling'],
['越低要求低频撤退越明显','Lower values require a more pronounced bass retraction'],
['音色差异门槛','Timbre Difference Threshold'],
['越高越要求 Fake Drop 与真 Drop 音色不同','Higher values require a greater timbral difference between the Fake Drop and true Drop'],
['假释放最长时长','Maximum Fakeout Duration'],
['限制短暂 Drop-like 片段的最长长度','Limits the maximum duration of a brief Drop-like segment'],
['重复事件间隔','Duplicate Event Distance'],
['越大越容易合并相近的重复候选','Higher values make nearby duplicate candidates more likely to be merged'],
['铺垫证据权重','Build-up Evidence Weight'],
['张力 / 能量上升的贡献','Contribution from rising tension / energy'],
['攻击证据权重','Attack Evidence Weight'],
['短时攻击强度的贡献','Contribution from short-term attack intensity'],
['撤回证据权重','Retraction Evidence Weight'],
['能量和低频撤回的贡献','Contribution from energy and bass retraction'],
['真 Drop 回归权重','True Drop Return Weight'],
['后续持续低频回归的贡献','Contribution from the subsequent sustained bass return'],
['部分释放权重','Partial Release Weight'],
['Fake Drop 与真 Drop 的低频 / 音色差异贡献','Contribution from bass / timbral differences between the Fake Drop and true Drop'],
[' · 已解析',' · Analyzed'],
[' · 尚未解析',' · Not analyzed'],
[' · 添加于 ',' · Added '],
['AI 识别结果会按原始分段顺序显示在这里。','AI results will appear here in the original segment order.'],
['分析后按 Intro / Build-up / Drop / Breakdown 等结构连续覆盖全曲','The full track will be continuously segmented into Intro / Build-up / Drop / Breakdown and other sections'],
['Chroma：暂无有效数据','Chroma: no valid data'],
['Chroma 重心 ','Chroma centroid '],
[' · 集中度 ',' · Concentration '],
['% · 稳定度 ','% · Stability '],
[' · 调性候选 ',' · Key candidates '],
[' · 调性候选不足',' · Insufficient key candidates'],
['Chroma：尚未分析','Chroma: not analyzed yet'],
['基于起音强度自相关估计；置信程度 ','Estimated using onset-strength autocorrelation; confidence '],
['%。复杂切分与半拍/双倍速度可能造成歧义。','%. Complex syncopation and half-time / double-time patterns may cause ambiguity.'],
[' · JSON 归档不包含原始音频',' · JSON archives do not include original audio'],
['高级评分权重','Advanced Scoring Weights'],
['调整五类证据在综合评分中的相对影响','Adjusts the relative contribution of five evidence types'],
['（未能保存到本地 Library：',' (Could not save to local Library: '],
['EDM structure engine 未加载','EDM structure engine not loaded'],
['分析完成 · ','Analysis complete · '],
[' · JSON 归档',' · JSON archive'],
['（脚本已执行，但未注册预期模块）',' (The script ran but did not register the expected module)'],
['加载失败。已尝试多个 CDN：','Loading failed. Tried multiple CDNs: '],
['。请检查当前网络是否能访问公共 CDN，然后重试。','. Check whether your network can access public CDNs, then try again.'],
['正在加载推理运行库（自动尝试备用 CDN）…','Loading inference runtime (automatically trying fallback CDNs)…'],
['界面语言','Interface language'],
['默认：跟随浏览器语言。不支持或无法获取时使用 English。','Default: follow the browser language. Use English when unavailable or unsupported.'],
['自动（浏览器）','Automatic (browser)'],
['跳转到主要内容','Skip to main content'],['设置','Settings'],['导出 JSON','Export JSON'],['导入 JSON','Import JSON'],
['音频工作台','Audio Workspace'],['等待音频','Waiting for audio'],['拖入音频文件，或点击选择','Drop an audio file here, or click to browse'],
['MP3 · WAV · FLAC · M4A · OGG · AAC（取决于浏览器解码支持）','MP3 · WAV · FLAC · M4A · OGG · AAC (depending on browser decoding support)'],
['上传 / 选择音频','Upload / Choose Audio'],['从 Library 选择','Choose from Library'],['尚未载入音频','No audio loaded'],
['文件仅保存在当前浏览器和设备中','Files are stored only in this browser and on this device'],
['上传的音频会自动加入 Library 并开始分析','Uploaded audio is automatically added to the Library and analyzed'],
['清空 Library','Clear Library'],['正在读取本地音频库…','Loading local audio library…'],['关闭 Library','Close Library'],
['IndexedDB 本地存储 · 不会上传原始音频 · 清除浏览器网站数据可能同时删除这些文件','Stored locally in IndexedDB · Original audio is never uploaded · Clearing browser site data may also delete these files'],
['播放或暂停','Play or pause'],['播放进度','Playback progress'],['音频波形','Audio waveform'],['声学特征','Acoustic Features'],
['开始分析','Analyze'],['节奏估计','Tempo estimate'],['BPM 估计','BPM estimate'],['时长','Duration'],['秒','seconds'],
['平均 RMS','Average RMS'],['动态范围','Dynamic Range'],['归一化','normalized'],['能量与频段变化','Energy & Frequency Bands'],
['基于原始混音','Based on the original mix'],['全曲连续分段','Full-track Segmentation'],['从 0 秒覆盖至总时长 · 无重叠 / 无空隙','Covers the full duration from 0s · No overlaps / no gaps'],
['分析后按 Intro / Build-up / Drop / Breakdown 等结构连续覆盖全曲','The full track will be continuously segmented into Intro / Build-up / Drop / Breakdown and other sections'],
['能量转折候选','Energy transition candidates'],['高能量 / 可能的 Drop','High energy / possible Drop'],['低能量 / 可能的 Breakdown','Low energy / possible Breakdown'],
['设置','Settings'],['管理工作台功能与开发者工具','Manage workspace features and developer tools'],['关闭设置','Close settings'],
['开发者选项','Developer Options'],['显示实验性分析工具与内部参数','Show experimental analysis tools and internal parameters'],
['启用开发者选项','Enable Developer Options'],['启用 DeepSeek AI 分析','Enable DeepSeek AI Analysis'],
['通过 DeepSeek API 分析当前曲目的结构与分段；默认关闭，启用后在工作区显示分析面板。','Analyze the current track structure and segments with the DeepSeek API. Disabled by default; enabling it shows the analysis panel in the workspace.'],
['启用实验版 Fake Drop 判定','Enable Experimental Fake Drop Detection'],
['使用更细的频谱、谐波与节奏对比逻辑；关闭时回到 72f1d61 基准版本','Uses more detailed spectral, harmonic, and rhythmic comparisons. When disabled, the baseline detector is used.'],
['显示 Fake Drop 参数滑块','Show Fake Drop Tuning Controls'],['仅调节实验版阈值与评分权重','Adjust experimental thresholds and scoring weights only'],
['启用实验性本地 AI 风格识别','Enable Experimental Local AI Genre Recognition'],
['仅在开发者选项开启后显示；默认关闭。该模型目前不适合作为正式分析结果。','Available only when Developer Options are enabled; off by default. This model is not currently suitable for production analysis.'],
['开发者选项默认关闭。普通分析使用固定的推荐参数，不需要日常调整。','Developer Options are off by default. Standard analysis uses recommended fixed parameters and requires no routine adjustments.'],
['Fake Drop 参数调节','Fake Drop Tuning'],['实验版专用 · 调整后重新计算当前分析','Experimental only · Recalculate the current analysis after changes'],
['参数保存在此设备','Settings are saved on this device'],['候选数','Candidates'],['当前使用实验版推荐参数','Using recommended experimental settings'],
['声学特征','Acoustic Features'],['关键结构事件','Key Structural Events'],['尚未分析','Not analyzed yet'],
['逐段风格画像','Segment Style Profiles'],['每个区间独立分析 · 声学证据优先','Each section is analyzed independently · Acoustic evidence first'],
['这里分析的是每一段的低频重心、亮度、频谱纹理和动态变化。它们是可解释的声学画像，不会把未经模型验证的推测冒充成 Riddim、Color Bass 等确定流派。','This section describes each segment’s bass focus, brightness, spectral texture, and dynamics. These are interpretable acoustic profiles, not unverified claims of specific genres such as Riddim or Color Bass.'],
['分析音频后生成每一段的独立画像','Analyze audio to generate an individual profile for each segment'],
['多曲比较','Multi-track Comparison'],['逐首分析后加入比较','Analyze tracks individually, then add them to the comparison'],
['＋ 加入当前曲目','＋ Add Current Track'],['生成共同风格画像','Generate Shared Style Profile'],['暂无曲目','No tracks yet'],
['多曲比较结果将在这里显示','Multi-track comparison results will appear here'],
['逐段 AI 流派识别','Segment Genre AI'],['使用 MTG Discogs-EffNet 400 类音乐风格模型。模型在浏览器本地运行，只分析现有分段，不预测或修改边界。','Uses the MTG Discogs-EffNet 400-class music genre model. It runs locally in the browser and analyzes existing segments without predicting or changing boundaries.'],
['无需登录 · 无 API Key · 无推理费用','No login · No API key · No inference fees'],
['首次使用需从模型托管源下载约 45.5 MB 权重；浏览器可能缓存模型。音频片段不会上传到推理服务器。模型运行需要网络连接。','The first run downloads about 45.5 MB of model weights. The browser may cache the model. Audio segments are not uploaded to an inference server. An internet connection is required to load the model.'],
['开始本地 AI 分类','Start Local AI Classification'],['载入并完成音频分析后可用。首次运行需要下载模型。','Available after loading and analyzing audio. The model must be downloaded on first use.'],
['复制调试信息','Copy Diagnostics'],['记录分类全过程，不包含音频或 API Key','Logs the classification process; excludes audio and API keys'],
['AI 识别结果会按原始分段顺序显示在这里。','AI results will appear here in the original segment order.'],
['模型来源：MTG Discogs-EffNet / Essentia.js。输出为 400 类标签的模型分数，并非校准概率。其 taxonomy 不覆盖所有 EDM 微流派。模型权重 CC BY-NC-SA 4.0；Essentia.js AGPL-3.0。','Model: MTG Discogs-EffNet / Essentia.js. Outputs are model scores across 400 labels, not calibrated probabilities. Its taxonomy does not cover every EDM subgenre. Model weights: CC BY-NC-SA 4.0; Essentia.js: AGPL-3.0.'],
['DeepSeek 综合分析','DeepSeek Analysis'],['音频特征在本地浏览器提取。只有结构化特征会发送给 DeepSeek，不会上传原始音频。API Key 可保存在此浏览器的本机存储中，不会写入分析导出文件；本机存储不是加密保险库，请勿在公用设备上保存。','Audio features are extracted locally in your browser. Only structured features are sent to DeepSeek; the original audio is never uploaded. The API key can be saved in this browser and is excluded from analysis exports. Browser storage is not encrypted; do not save keys on shared devices.'],
['DeepSeek API Key','DeepSeek API Key'],['清除已保存的 Key','Clear Saved Key'],['仅保存在此设备的浏览器中','Stored only in this browser on this device'],
['模型','Model'],['报告输出语言','Report Language'],['自定义语言','Custom language'],['界面语言','Interface language'],['默认：跟随浏览器语言。不支持或无法获取时使用 English。','Default: follow the browser language. Use English when unavailable or unsupported.'],['自动（浏览器）','Automatic (browser)'],['例如：日本語、한국어、Français','e.g. 日本語, 한국어, Français'],
['选择报告正文使用的语言；自定义时请填写语言名称。','Choose the language for the report. For a custom option, enter the language name.'],
['额外分析重点（可选）','Additional Analysis Focus (Optional)'],['例如：重点判断 Drop 起点、Drop 内部 switch，以及 bass 音色设计','e.g. Focus on Drop entry points, switches within a Drop, and bass sound design'],
['生成 AI 深度报告','Generate AI Analysis'],['分析报告','Analysis Report'],['先载入并分析音频，再生成 AI 报告','Load and analyze audio before generating an AI report'],
['分析边界','Analysis Limitations'],['当前版本在浏览器本地提取分帧 RMS、频带能量、谱质心、谱通量近似值、起音密度与 BPM 粗估。','This version extracts frame-level RMS, band energy, spectral centroid, approximate spectral flux, onset density, and a rough BPM estimate locally in the browser.'],
['段落标签由能量变化推断。Fake Drop、Mid-drop Switch、具体 bass patch 与音色层次不能仅靠统计特征确证，必须结合听感或更专门的模型复核。','Section labels are inferred from energy changes. Fake Drops, mid-drop switches, specific bass patches, and timbral layers cannot be confirmed from statistics alone; listening or specialized models are needed.'],
['下载 TXT 报告','Download TXT Report'],['清空当前音频','Clear Current Audio'],['本地优先 · 无需构建步骤 · 无需付费托管','Local-first · No build step · No paid hosting required'],
['当前浏览器无法启用本地 Library','The local Library is unavailable in this browser'],['Library 还是空的。上传音频后会自动保存在这里。','Your Library is empty. Uploaded audio will be saved here automatically.'],
['已解析','Analyzed'],['尚未解析','Not analyzed'],['添加于','Added'],['载入','Load'],['Library 中找不到音频数据','Audio data not found in the Library'],
['Library 载入失败：','Failed to load from Library: '],['删除','Delete'],['从本地 Library 删除「','Delete “'],['」？不会删除当前已经载入的音频。','” from the local Library? The currently loaded audio will not be removed.'],
['已从 Library 删除：','Removed from Library: '],['删除失败：','Delete failed: '],['保存在当前浏览器和设备 · 已使用约 ','Stored in this browser and on this device · Approx. '],
['（包含本网站其他本地数据）',' (including other local data for this site)'],['读取 Library 失败：','Failed to read Library: '],
['暂无可用段落画像','No segment profiles available'],['暂无有效数据','No valid data available'],['重心','Centroid'],['集中度','Concentration'],['稳定度','Stability'],
['调性候选','Key candidates'],['调性候选不足','Insufficient key candidates'],['暂无足够的差异化声学证据','Not enough distinctive acoustic evidence'],
['数据充分度：','Data sufficiency: '],['结构分段引擎未返回有效区间；当前显示全曲连续兜底区间','The segmentation engine returned no valid sections; showing a continuous full-track fallback segment.'],
['较明显的节奏周期','A clear rhythmic periodicity'],['节奏周期较弱','Weak rhythmic periodicity'],['未检测到稳定节奏','No stable rhythm detected'],
['复杂切分与半拍/双倍速度可能造成歧义。','Complex syncopation and half-time/double-time patterns may cause ambiguity.'],
['暂无关键结构事件','No key structural events'],['参数无法写入本地存储：','Could not save settings to local storage: '],
['检测灵敏度','Detection Sensitivity'],['控制什么样的短暂释放会进入候选','Controls which brief releases become candidates'],
['撤回与音色判定','Retraction & Timbre Assessment'],['要求假释放之后出现怎样的撤退和音色变化','Defines the retraction and timbral changes expected after a fakeout'],
['事件时间处理','Event Timing'],['限制片段长度与相邻候选的合并距离','Limits segment duration and the merge distance between nearby candidates'],
['高级评分权重','Advanced Scoring Weights'],['调整五类证据在综合评分中的相对影响','Adjusts the relative contribution of five evidence types'],
['证据权重','Evidence Weights'],['权重会按总和归一化，改变各类证据的相对贡献','Weights are normalized by their sum to adjust the relative contribution of each evidence type'],
['参数已保存；载入并分析音频后即可实时预览','Settings saved. Load and analyze audio to preview the result.'],
['正在根据当前参数重新计算 Fake Drop…','Recalculating Fake Drop detection with current settings…'],
['已实时更新 · ','Updated live · '],[' 个 Fake Drop 候选',' Fake Drop candidates'],['预览失败：','Preview failed: '],
['已恢复默认参数','Default settings restored'],['JSON 已复制到剪贴板','JSON copied to clipboard'],['载入中','Loading'],['正在载入音频…','Loading audio…'],
['自动分析中','Auto-analyzing'],['音频已载入，正在自动解析…','Audio loaded. Analysis is starting automatically…'],['解码失败','Decoding failed'],
['音频解码失败：','Audio decoding failed: '],['。你可以点击“开始分析”重试','. You can retry by clicking “Analyze”.'],
['请先上传音频或从 Library 载入音频','Upload an audio file or load one from the Library first'],
['准备分析','Preparing analysis'],['音频尚未成功解码，请重新选择文件','Audio could not be decoded. Please select the file again'],
['分析中','Analyzing'],['结构引擎未返回有效分段','The structure engine returned no valid segments'],
['结构引擎未返回有效分段，已显示全曲兜底区间','The structure engine returned no valid segments; showing a full-track fallback section'],
['Fake Drop 细分暂不可用，已保留全曲连续分段','Fake Drop refinement is unavailable; continuous full-track segmentation is preserved'],
['结构分析异常：','Structure analysis error: '],['结构分析出现异常，已保留全曲连续显示：','An error occurred during structure analysis; continuous full-track display is preserved: '],
['结构分析模块未加载，已显示全曲兜底区间','The structure analysis module did not load; showing a full-track fallback section'],
['分析完成 · 分段降级','Analysis complete · fallback segmentation'],['分析完成','Analysis complete'],['分析已取消','Analysis cancelled'],
['分析失败：','Analysis failed: '],['等待分析','Waiting for analysis'],['确定删除 Library 中的全部音频文件？此操作无法撤销。','Delete all audio files in the Library? This action cannot be undone.'],
['本地 Library 已清空','Local Library cleared'],['清空 Library 失败：','Failed to clear Library: '],['无法播放此音频：','Unable to play this audio: '],
['已清空当前音频','Current audio cleared'],['请先分析音频','Analyze the audio first'],['文件格式不正确，或不是 Music Analyzer 导出的分析 JSON','Invalid file format or not an analysis JSON exported by Music Analyzer'],
['文件中没有可显示的结构分段','The file contains no structural segments to display'],['分析归档','Analysis Archive'],['已导入分析结果','Analysis imported'],
['分析结果已导入。可以查看分段、事件、导出报告或生成 AI 解读；JSON 不包含原始音频，因此不能播放或重新分析','Analysis imported. You can review segments and events, export a report, or generate an AI interpretation. JSON does not contain original audio, so playback and re-analysis are unavailable'],
['JSON 导入失败：','JSON import failed: '],['已从此设备恢复上次保存的 Key','Restored the previously saved API key from this device'],
['浏览器存储不可用，本次输入不会跨会话保存','Browser storage is unavailable. This input will not persist between sessions'],
['已保存在此设备','Saved on this device'],['未保存 API Key','No API key saved'],['无法保存：浏览器存储不可用','Could not save: browser storage is unavailable'],
['已清除本机保存的 Key','Saved API key removed from this device'],['无法访问浏览器存储','Browser storage is inaccessible'],
['请先填写 DeepSeek API Key','Enter your DeepSeek API key first'],['请填写自定义输出语言','Enter a custom output language'],
['正在连接 DeepSeek…','Connecting to DeepSeek…'],['正在等待模型输出…','Waiting for model output…'],['浏览器未提供流式响应，请更新浏览器后重试','The browser did not provide a streaming response. Update your browser and try again.'],
['正在流式生成报告…','Streaming report…'],['模型没有返回可显示的正文内容','The model returned no displayable content'],['报告生成完成','Report generated'],
['请求失败：','Request failed: '],['暂未生成报告','No report generated yet'],['本地 AI 风格识别已关闭。','Local AI genre recognition is disabled.'],
['切换开发者分析模式失败：','Failed to switch Developer Analysis Mode: '],['音频播放器暂时无法播放此文件（代码','The audio player cannot currently play this file (code '],
['仍可尝试本地分析','Local analysis may still be possible'],['暂无 AI 识别结果','No AI results yet'],['已完成','Completed'],
['证据不足','Insufficient evidence'],['失败','Failed'],['模型分数不是校准概率。','Model scores are not calibrated probabilities.'],
['建议人工复核 · ','Manual review recommended · '],['个模型窗口',' model windows'],['模型窗口','Model windows'],['未完成','Incomplete'],
['浏览器拒绝复制，请检查剪贴板权限','The browser blocked copying. Check clipboard permissions.'],
['已复制调试信息，可直接粘贴给 ChatGPT。','Diagnostics copied. You can paste them into ChatGPT.'],['复制失败：','Copy failed: '],
['本地 AI 模块未加载，请刷新页面重试','Local AI module did not load. Refresh the page and try again'],
['请先载入并分析原始音频','Load and analyze the original audio first'],['正在初始化本地模型…','Initializing local model…'],
['本地 AI 分类中','Local AI classification in progress'],['个目标片段 · 成功',' target segments · successful'],
['结果已逐段显示','Results are displayed segment by segment'],['正在加载本地模型…','Loading local model…'],
['正在识别第','Classifying segment '],['个目标片段 ·',' target segments ·'],['第','Segment '],['个目标片段 · 正在运行模型…',' target segments · running model…'],
['没有检测到 Drop 或 High Energy 片段；其他结构段落已按要求跳过。','No Drop or High Energy segments were detected. Other structural sections were skipped as requested.'],
['本地识别完成：成功','Local classification complete: '],['个目标片段，失败',' target segments succeeded, '],
['个；其他结构段落已跳过，原始分段边界未修改。',' failed. Other structural sections were skipped; original segment boundaries were not changed.'],
['本地 AI 分类已取消','Local AI classification cancelled'],['本地 AI 分类失败：','Local AI classification failed: '],
['模型初始化失败','Model initialization failed'],['分类已取消','Classification cancelled'],['本地模型 Worker 发生错误','Local model worker error'],
['分段没有可用音频样本','No audio samples are available for this segment'],['片段短于 ','Segment is shorter than '],[' 秒，模型证据不足',' seconds; insufficient model evidence'],
['片段超过 ','Segment exceeds '],[' 秒的单次处理上限',' seconds, the per-run processing limit'],
['当前浏览器不支持 OfflineAudioContext','This browser does not support OfflineAudioContext'],
['模型分数是多标签模型的激活值，不是经过校准的概率。Discogs taxonomy 不包含 Riddim、Tearout、Color Bass 等全部细分流派。','Model scores are multi-label activations, not calibrated probabilities. The Discogs taxonomy does not include every subgenre, such as Riddim, Tearout, or Color Bass.'],
['缺少音频或有效分段','Audio or valid segments are missing'],['没有检测到可供 AI 分类的 Drop 或 High Energy 片段。','No Drop or High Energy segments are available for AI classification.'],
['首次使用需下载约 45.5 MB 模型权重；之后可使用浏览器缓存。','The first use requires downloading about 45.5 MB of model weights. The browser cache can be used afterward.'],
['正在提取第 ','Extracting segment '],[' 个目标片段…','…'],
['较强','Strong'],['中等','Moderate'],['较弱','Weak'],
['调性候选不是概率；失谐音色、强打击乐、噪声型 Bass 和较短区间都可能造成误判。','Key candidates are not probabilities. Detuned sounds, strong percussion, noisy bass, and short segments can cause misclassification.'],
['低频占比突出','Bass-heavy'],['Sub / Bass 在本段频谱能量中占比较高','Sub / Bass accounts for a large share of this segment’s spectral energy'],
['中频层次突出','Strong midrange layers'],['中频比例高于本曲多数区间','Midrange proportion is higher than in most sections of this track'],
['频段分布较均衡','Balanced frequency distribution'],['明亮 / 高频延展','Bright / extended highs'],
['谱质心、Air 或频谱滚降位置偏高','Spectral centroid, air, or spectral roll-off is relatively high'],
['暗色 / 低频重心','Dark / bass-focused'],['高频延展相对收敛，能量重心偏低','High-frequency extension is restrained and the energy focus is lower'],
['亮度适中','Moderate brightness'],['粗粝 / 噪声感较强','Rough / noise-rich texture'],
['谱平坦度高于本曲多数区间','Spectral flatness is higher than in most sections of this track'],
['频谱较集中','Concentrated spectrum'],['谱平坦度较低，频谱能量更集中','Lower spectral flatness; spectral energy is more concentrated'],
['纹理复杂度适中','Moderate texture complexity'],['音色变化活跃','Active timbral variation'],
['频谱通量较高，短时频谱变化明显','Higher spectral flux and pronounced short-term spectral changes'],
['音色相对稳定','Relatively stable timbre'],['频谱通量较低，短时变化较少','Lower spectral flux and fewer short-term changes'],
['音高类分布较集中','Concentrated pitch-class distribution'],['Chroma 音高类能量集中度较高','Chroma energy is concentrated among fewer pitch classes'],
['音高类分布较稳定','Stable pitch-class distribution'],['段内 Chroma 轮廓保持相对稳定','The Chroma profile remains relatively stable within the segment'],
['音高类分布变化较多','Variable pitch-class distribution'],['段内 Chroma 轮廓随时间变化明显','The Chroma profile changes noticeably over time'],
['均衡型声学纹理','Balanced acoustic texture'],['低频主导 · 高频层叠型','Bass-led · layered highs'],['低频主导 · 粗粝纹理型','Bass-led · rough texture'],
['低频主导 · 厚重型','Bass-led · heavy'],['明亮 · 高频粗粝型','Bright · rough highs'],['明亮 · 高频延展型','Bright · extended highs'],
['宽频 · 高噪声纹理型','Wideband · noise-rich texture'],['高动态 · 音色变化型','High dynamics · changing timbre'],
['集中 · 相对干净型','Focused · relatively clean'],['较充分','High'],['一般','Average'],['有限','Limited'],
['未分类段落','Unclassified segment'],['这是基于本段真实音频帧的声学画像；标签描述音色与频谱特征，不等同于人工确认的子流派。','This acoustic profile is based on actual audio frames in the segment. Labels describe timbre and spectral traits, not human-verified subgenres.'],
['本段较短，声学样本有限；画像仅作提示，建议结合试听确认。','This segment is short and has limited acoustic samples. Treat the profile as a hint and verify by listening.'],
['当前基础引擎未加载 Discogs-EffNet / MAEST / CLAP 等预训练权重，未输出模型流派概率。','The current base engine has not loaded pretrained Discogs-EffNet / MAEST / CLAP weights and does not output model-based genre probabilities.'],
['渐进式 Drop 进入候选','Gradual Drop entry candidate'],['低频能量在多个连续时间窗内逐步增强','Bass energy gradually increases across consecutive time windows'],
['低频占比与整体能量共同上升','Bass proportion and overall energy rise together'],
['进入后仍保持低频与能量，不是单个瞬态峰值','Bass and energy remain elevated after entry, rather than forming a single transient peak'],
['持续低频回归 / Drop 进入候选','Sustained bass return / Drop entry candidate'],
['低频与整体能量在短时间内共同回归','Bass and overall energy return together over a short period'],
['Bass 占比达到本曲较高区间','Bass proportion reaches a high range for this track'],
['该低频状态持续多个时间窗，不是单次 Kick 瞬态','This bass state persists across multiple time windows rather than a single Kick transient'],
['Fake Drop 序列候选','Fake Drop sequence candidate'],['出现独立的短时释放 / Drop-like 攻击','A distinct brief release / Drop-like attack occurs'],
['释放后低频与整体能量均明显撤回','Bass and overall energy clearly recede after the release'],
['后续才进入持续的渐进式低频释放','A sustained, gradual bass release follows later'],
['假释放后的低频撤回区','Bass retraction after the fakeout'],
['前段存在铺垫 / 张力上升','Build-up / tension increase before the event'],
['假释放前存在明显的短时攻击','A clear short attack occurs before the fakeout'],
['出现短暂的 Drop-like 能量 / 频谱 / 起音变化','A brief Drop-like change in energy, spectrum, and onset activity occurs'],
['假释放后低频与整体能量明显撤回','Bass and overall energy clearly recede after the fakeout'],
['假释放与真正 Drop 前端的音色 / 频谱存在明显差异','The fakeout differs noticeably from the true Drop entrance in timbre and spectrum'],
['短暂释放被快速截断，后续出现更持续的 Drop','The brief release is quickly cut off, followed by a more sustained Drop'],
['同时参考了紧邻的 Breakdown / Build-up 后半段，避免脱离局部上下文比较','The adjacent Breakdown / latter half of the Build-up is also considered to preserve local context'],
['前置上下文不足，主要依据真正 Drop 前端进行比较','Insufficient preceding context; comparison relies mainly on the true Drop entrance'],
['前段首个变奏未在后续活跃段落中重复（弱支持证据）','The first variation does not recur in later active sections (weak supporting evidence)'],
['前段音色特征在后续变奏中再次出现（仅作弱反证，不否定 Fake Drop）','Earlier timbral features recur in later variations (weak counter-evidence only; does not rule out a Fake Drop)'],
['后续变奏重复性证据不足，不影响主要音色判断','Evidence of recurring later variations is insufficient and does not affect the primary timbral assessment'],
['随后出现持续的低频与能量重新进入','Sustained bass and energy return afterward'],
['短暂的 Drop-like 假释放，随后发生明显撤回','A brief Drop-like fakeout followed by a clear retraction'],
['假释放后的低频撤回 / 二次蓄力区','Bass retraction / second build-up after the fakeout'],
['假释放之后出现持续的真实低频回归','A sustained return of the true bass Drop follows the fakeout']
];
const zhToEn=new Map(pairs),enToZh=new Map(pairs.map(([zh,en])=>[en,zh]));
const state={locale:'en',manual:false};
const sourceText=new WeakMap(),lastText=new WeakMap(),sourceAttr=new WeakMap(),lastAttr=new WeakMap();
const detect=()=>{try{const lang=String(navigator.language||navigator.languages?.[0]||'').toLowerCase();return lang.startsWith('zh')?'zh':'en'}catch(_){return'en'}};
const readChoice=()=>{try{return localStorage.getItem(KEY)||'auto'}catch(_){return'auto'}};
const writeChoice=v=>{try{localStorage.setItem(KEY,v)}catch(_){}};
const translateText=(value,locale)=>{
 const map=locale==='zh'?enToZh:zhToEn;
 if(map.has(value))return map.get(value);
 let out=value;
 for(const [from,to] of map){if(from.length>2&&out.includes(from))out=out.split(from).join(to)}
 return out;
};
function applyText(node){
 if(node.nodeType!==Node.TEXT_NODE||!node.parentElement)return;
 const parent=node.parentElement;
 if(parent.closest('script,style,code,pre,textarea,[contenteditable="true"]'))return;
 const current=node.data;
 const previous=lastText.get(node);
 let source;
 if(previous===current&&sourceText.has(node))source=sourceText.get(node);
 else{source=current;sourceText.set(node,source)}
 const rendered=translateText(source,state.locale);
 if(rendered!==current){lastText.set(node,rendered);node.data=rendered}else lastText.set(node,current);
}
function applyAttrs(el){
 if(!(el instanceof Element))return;
 for(const attr of ['placeholder','title','aria-label','aria-description','alt']){
  if(!el.hasAttribute(attr))continue;
  const current=el.getAttribute(attr),prev=lastAttr.get(el)?.[attr];
  const originals=sourceAttr.get(el)||{};
  let source;
  if(prev===current&&Object.prototype.hasOwnProperty.call(originals,attr))source=originals[attr];
  else{source=current;originals[attr]=source;sourceAttr.set(el,originals)}
  const rendered=translateText(source,state.locale);
  const bag=lastAttr.get(el)||{};
  if(rendered!==current){el.setAttribute(attr,rendered);bag[attr]=rendered;lastAttr.set(el,bag)}
  else{bag[attr]=current;lastAttr.set(el,bag)}
 }
}
function walk(root=document){
 if(root.nodeType===Node.TEXT_NODE){applyText(root);return}
 if(root.nodeType===Node.ELEMENT_NODE)applyAttrs(root);
 root.childNodes?.forEach(walk);
}
function applyLocale(locale){
 state.locale=locale==='zh'?'zh':'en';
 document.documentElement.lang=state.locale==='zh'?'zh-CN':'en';
 walk();
}
function mountControl(){
 const host=document.querySelector('.settings-card');
 if(!host||document.getElementById('localePreference'))return;
 const section=document.createElement('div');section.className='settings-option';section.id='localePreference';
 const label=document.createElement('div');const strong=document.createElement('strong');strong.textContent=state.locale==='zh'?'界面语言':'Interface language';const desc=document.createElement('p');desc.className='subtle';desc.textContent=state.locale==='zh'?'默认：跟随浏览器语言。不支持或无法获取时使用 English。':'Default: follow the browser language. Use English when unavailable or unsupported.';label.append(strong,desc);
 const select=document.createElement('select');select.id='localeSelect';select.setAttribute('aria-label','Interface language');select.className='locale-select';
 [['auto',state.locale==='zh'?'自动（浏览器）':'Automatic (browser)'],['en','English'],['zh','简体中文']].forEach(([value,text])=>{const option=document.createElement('option');option.value=value;option.textContent=text;select.append(option)});
 select.value=readChoice();select.addEventListener('change',()=>{writeChoice(select.value);applyLocale(select.value==='auto'?detect():select.value)});
 section.append(label,select);const developer=host.querySelector('.settings-option');if(developer)host.insertBefore(section,developer);else host.append(section);
}
function init(){
 const choice=readChoice();applyLocale(choice==='auto'?detect():choice);
 mountControl();
 const observer=new MutationObserver(records=>{for(const record of records){if(record.type==='characterData')applyText(record.target);else{if(record.target.nodeType===Node.ELEMENT_NODE)applyAttrs(record.target);record.addedNodes?.forEach(walk)}}});
 observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['placeholder','title','aria-label','aria-description','alt']});
 const style=document.createElement('style');style.textContent='#localePreference{align-items:center}#localePreference .locale-select{min-width:150px;max-width:48%;padding:9px 10px;border:1px solid #3b4965;border-radius:9px;background:#0d1420;color:#e8ecf5;font:inherit}#localePreference .locale-select:focus-visible{outline:2px solid #a99aff;outline-offset:2px}@media(max-width:560px){#localePreference{align-items:flex-start;flex-direction:column}#localePreference .locale-select{max-width:none;width:100%;min-height:42px}}';document.head.append(style);const settings=document.getElementById('settingsBtn');settings?.addEventListener('click',()=>{mountControl();const select=document.getElementById('localeSelect');if(select)select.value=readChoice()},{capture:true});
 window.MusicAnalyzerI18n={getLocale:()=>state.locale,setLocale:locale=>{writeChoice(locale);applyLocale(locale==='auto'?detect():locale)},t:value=>translateText(value,state.locale)};
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();