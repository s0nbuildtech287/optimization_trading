# TỔNG QUAN CHIẾN LƯỢC TOÀN BỘ BOT TRADING (SPOT & 6 BOTS FUTURES)

> Tài liệu kỹ thuật chi tiết về thuật toán, chỉ báo kỹ thuật, điều kiện vào/ra lệnh và cơ chế quản trị rủi ro của hệ thống Trading tự động.  
> Cập nhật: Tháng 11/2026 — Môi trường vận hành: Binance Live Stream (M15 / H4).

---

## MỤC LỤC
1. [Triết lý Thiết kế & Phân bổ Vốn ($100 / Bot)](#1-triết-lý-thiết-kế--phân-bổ-vốn-100--bot)
2. [Chiến lược Spot: Smart RSI DCA](#2-chiến-lược-spot-smart-rsi-dca)
3. [Bot 1 (Futures): Trend Pullback (EMA 200/50/21 + RSI)](#3-bot-1-futures-trend-pullback-ema-2005021--rsi)
4. [Bot 2 (Futures): Bollinger Reversion (Sideway Mean-Reversion)](#4-bot-2-futures-bollinger-reversion-sideway-mean-reversion)
5. [Bot 3 (Futures): Breakout Momentum (Donchian 20 + Vol Spike)](#5-bot-3-futures-breakout-momentum-donchian-20--vol-spike)
6. [Bot 4 (Futures): H4 Trend Sniper (Donchian 55 + EMA 50/200 - Turtle)](#6-bot-4-futures-h4-trend-sniper-donchian-55--ema-50200---turtle)
7. [Bot 5 (Futures): TTM Squeeze Breakout (Bollinger + Keltner Lò Xo)](#7-bot-5-futures-ttm-squeeze-breakout-bollinger--keltner-lò-xo)
8. [Bot 6 (Futures): H4 Trend Breakout (Donchian 40 + Chandelier Trailing & Lãi kép 2%)](#8-bot-6-futures-h4-trend-breakout-donchian-40--chandelier-trailing--lãi-kép-2)
9. [Hệ thống Quản trị Rủi ro Danh mục & Phanh dừng Khẩn cấp](#9-hệ-thống-quản-trị-rủi-ro-danh-mục--phanh-dừng-khẩn-cấp)

---

## 1. Triết lý Thiết kế & Phân bổ Vốn ($100 / Bot)

Hệ thống được thiết kế theo mô hình Đấu trường Đa chiến lược (Multi-Strategy Tournament):
* Tính độc lập: Mỗi con bot quản lý một ví ảo riêng với vốn khởi điểm cố định $100.00 USDT.
* Đa dạng hóa phong cách: Kết hợp hài hòa giữa Trend Following (ăn sóng dài), Mean Reversion (bắt biên sideway), Breakout/Squeeze (bắt nổ biến động), và Momentum Rotation (xoay trục theo coin dẫn dắt).
* Bảo vệ tài khoản nhỏ: Không sử dụng Martingale/nhồi lệnh vô tội vạ; mọi lệnh Futures đều có Stop Loss tự động theo độ biến động thực tế (ATR) và tỷ lệ Lời:Lỗ (Risk:Reward) tối thiểu từ 1:1.5 đến 1:2.5.
* Chuẩn hóa rủi ro: Áp dụng phương pháp định cỡ vị thế theo rủi ro định lượng (Risk-Based Sizing) khống chế mức lỗ ở 2% vốn (tái đầu tư lãi kép 2% Equity, khởi điểm $2.00 / lệnh với vốn $100), loại bỏ rủi ro cháy tài khoản.

---

## 2. Chiến lược Spot: Smart RSI DCA

Chiến lược gom hàng giao ngay (Spot) an toàn, tích sản dựa trên vùng điều chỉnh quá bán và quản trị vốn theo từng đợt mua (Tranche).

* Khung thời gian: Nến 15 phút (M15).
* Danh mục áp dụng (5 coin an toàn): `BTCUSDT`, `ETHUSDT`, `SOLUSDT`, `BNBUSDT`, `PAXGUSDT`.
* Kích thước 1 đợt mua (Tranche): Mặc định $20.00 USDT (20% vốn ban đầu).
* Đòn bẩy: 1x (Giao ngay không vay nợ).

### 2.1. Điều kiện Mua gom (Buy Entry)
1. Bộ lọc danh mục: Coin phải nằm trong danh mục 5 mã được cấp phép.
2. Bộ lọc xu hướng vĩ mô H4 (Macro Trend Filter): Giá hiện tại không được thấp hơn 2.5% so với EMA50 khung H4.
3. Xác nhận H4: RSI(14) khung H4 phải từ 35 trở lên, tránh mua khi xu hướng giảm quá mạnh.
4. Tín hiệu Quá bán M15: Chỉ báo $RSI(14) \le 35$.
5. Quy tắc Gom thêm (DCA Rules - Khi đã có vị thế):
   * Quy tắc bước giá: Giá hiện tại phải thấp hơn ít nhất 3% so với giá vốn trung bình (`avg_buy_price`) trước đó mới được mua tranche tiếp theo.
   * Giới hạn số lần gom: Tối đa 3 tranches cho mỗi coin (tối đa $60 / coin), tránh việc dồn toàn bộ vốn vào 1 mã duy nhất.
   * Phanh dừng DCA (DCA Stop): Nếu vị thế đang âm từ 6% trở lên, bot không gom thêm.

### 2.2. Điều kiện Thoát lệnh (Exit Rules)
* Chốt lời theo từng coin: BTC/ETH ở $\ge +4.5\%$, SOL/BNB ở $\ge +5.0\%$, PAXG ở $\ge +3.0\%$ so với giá vốn trung bình; bot bán sạch vị thế.
* Cắt lỗ bảo vệ (Stop Loss): Tự động bán sạch khi mức lỗ chạm $\le -9.0\%$ so với giá vốn trung bình.
* Giới hạn thời gian giữ: Tự động thoát sau tối đa 21 ngày kể từ lần mở vị thế hiện tại.

---

## 3. Bot 1 (Futures): Trend Pullback (EMA 200/50/21 + RSI)

Chiến lược đi theo dòng chảy xu hướng chính của thị trường và bắt điểm vào lệnh tại các nhịp hồi kỹ thuật lành mạnh.

* Khung thời gian: 15 phút (M15).
* Đòn bẩy: 5x (Isolated Margin).
* Rủi ro mỗi lệnh: Tái đầu tư lãi kép 2% vốn hiện tại (`0.02 * Equity`, khởi điểm $2.00 / lệnh với vốn $100).
* Danh mục theo dõi (5 coin): `BTCUSDT`, `ETHUSDT`, `SOLUSDT`, `BNBUSDT`, `PAXGUSDT`.

### 3.1. Tín hiệu Mở vị thế LONG (Mua theo xu hướng tăng)
1. Cấu trúc Xu hướng Tăng & Xác nhận H4:
   * Giá hiện tại nằm trên đường $EMA 200$ (`currentClose > ema200`).
   * Đường $EMA 50 > EMA 200$, độ dốc EMA 200 hướng lên.
   * Đồng pha vĩ mô H4: Đường $EMA 20 \ge EMA 50$ trên khung H4 (tuyệt đối không mở Long nếu khung lớn đang cắm đầu giảm).
2. Nhịp hồi (Pullback) & Nến Xác nhận (Confirmation Candle):
   * Giá chạm hoặc lùi về sát đường $EMA 21$ (trong biên độ $\pm 0.3\%$).
   * Bắt buộc có nến XANH rút chân/đảo chiều đóng cửa giữ vững trên EMA21 (loại bỏ hoàn toàn rủi ro bắt dao rơi nến đỏ).
3. Sức mạnh xung lực:
   * $40 \le RSI(14) \le 65$ (vùng điều chỉnh lành mạnh, chưa bị hưng phấn quá mua $> 70$).

### 3.2. Tín hiệu Mở vị thế SHORT (Đánh theo xu hướng giảm)
1. Cấu trúc Xu hướng Giảm: Giá $< EMA 200$, $EMA 50 < EMA 200$, đồng pha giảm trên H4 ($EMA 20 < EMA 50$).
2. Nhịp hồi lên & Nến Đỏ từ chối: Giá giật lên chạm $EMA 21$ và đóng nến ĐỎ xác nhận bị bán ép xuống.
3. Sức mạnh xung lực: $35 \le RSI(14) \le 60$ (chưa bị quá bán $< 30$).

### 3.3. Quản trị Rủi ro & Mục tiêu
* Stop Loss (SL): Đặt tại $1.5 \times ATR(14)$ (tối thiểu 0.8% giá với crypto, 0.35% với PAXG).
* Take Profit (TP): Đặt tại tỷ lệ R:R = 1:2.0 ($2.0 \times \text{Khoảng cách SL}$, ăn $4.00 / lệnh).
* Kéo dời hòa vốn (Breakeven): Khi giá đi được $1.4R$ ($1.40), tự động dời SL về điểm hòa vốn (+0.05% phí sàn).

---

## 4. Bot 2 (Futures): Bollinger Reversion (Sideway Mean-Reversion)

Chiến lược săn tìm lợi nhuận trong thị trường đi ngang (Sideway) bằng cách bắt nhịp đảo chiều khi giá chạm dải biên Bollinger Bands và hồi quy về giá trị trung bình.

* Khung thời gian: 15 phút (M15).
* Đòn bẩy: 5x.
* Rủi ro mỗi lệnh: Tái đầu tư lãi kép 2% vốn hiện tại (`0.02 * Equity`, khởi điểm $2.00 / lệnh với vốn $100).
* Danh mục theo dõi (5 coin): `BTCUSDT`, `ETHUSDT`, `SOLUSDT`, `BNBUSDT`, `PAXGUSDT`.

### 4.1. Bộ lọc Bắt buộc (Trend Filter)
* Quy tắc ADX: Chỉ báo $ADX(14)$ phải $< 23$.
* Lý do: Nếu $ADX \ge 23$, thị trường đang có xu hướng mạnh (Uptrend hoặc Downtrend dốc), dải Bollinger sẽ mở miệng chạy theo trend. Bắt đảo chiều lúc này rất nguy hiểm, bot sẽ đứng ngoài hoàn toàn.

### 4.2. Tín hiệu Vào lệnh An toàn
* LONG (Bắt bật dải dưới):
   * Giá nến trước hoặc nến này thọc thủng dải dưới $BB_{\text{Lower}} (20, 2)$.
   * Nến hiện tại rút chân đóng cửa trở lại bên trên $BB_{\text{Lower}}$.
   * Bắt buộc là nến XANH (đóng cửa cao hơn mở cửa) xác nhận lực cầu bật nảy.
   * $RSI(14) \le 38$ (xác nhận quá bán ngắn hạn).
* SHORT (Bắt đảo chiều dải trên):
   * Giá nến chọc thủng dải trên $BB_{\text{Upper}} (20, 2)$.
   * Nến hiện tại rụt cổ đóng cửa tụt lại dưới $BB_{\text{Upper}}$.
   * Bắt buộc là nến ĐỎ xác nhận lực bán ép xuống.
   * $RSI(14) \ge 62$ (xác nhận quá mua ngắn hạn).

### 4.3. Quản trị Rủi ro & Mục tiêu
* Stop Loss: $1.2 \times ATR(14)$.
* Take Profit: Mục tiêu cố định tại trục giữa Bollinger/SMA20. Bot chỉ vào lệnh khi khoảng cách từ điểm vào đến SMA20 đạt ít nhất $1.2R$; không tự động chọn TP 1.4R hoặc 1.5R.

---

## 5. Bot 3 (Futures): Breakout Momentum (Donchian 20 + Vol Spike)

Chiến lược săn các pha bùng nổ phá vỡ khỏi vùng tích lũy ngắn hạn đi kèm dòng tiền lớn.

* Khung thời gian: 15 phút (M15).
* Đòn bẩy: 5x.
* Rủi ro mỗi lệnh: Tái đầu tư lãi kép 2% vốn hiện tại (`0.02 * Equity`, khởi điểm $2.00 / lệnh với vốn $100).
* Danh mục theo dõi (5 coin an toàn): `BTCUSDT`, `ETHUSDT`, `SOLUSDT`, `BNBUSDT`, `PAXGUSDT`.

### 5.1. Tín hiệu Mở vị thế
* LONG (Breakout phá đỉnh):
  * Giá đóng cửa nến vượt qua đỉnh cao nhất của 20 nến trước đó (`currentClose > HighestHigh(20)`).
  * Khối lượng giao dịch bùng nổ mạnh: $Volume_{\text{nến}} \ge 2.0 \times SMA(Volume, 20)$.
  * Lọc phá vỡ giả (False Breakout): Thân nến phải chiếm ít nhất 60% chiều dài cây nến (nến đặc), giá đóng cửa nằm ở 35% sát đỉnh nến (>= 65% biên độ).
* SHORT (Breakdown phá đáy):
  * Giá đóng cửa nến thủng đáy thấp nhất của 20 nến trước đó (`currentClose < LowestLow(20)`).
  * Khối lượng bùng nổ: $Volume_{\text{nến}} \ge 2.0 \times SMA(Volume, 20)$.
  * Nến đỏ đặc dứt khoát, giá đóng cửa nằm ở 35% sát đáy nến (>= 65% biên độ).

### 5.2. Quản trị Rủi ro & Mục tiêu
* Stop Loss: $1.4 \times ATR(14)$.
* Take Profit: Tỷ lệ R:R = 1:2.0 ($2.00 / lệnh).
* Breakeven: Kéo SL về hòa vốn khi giá chạy được $1.4R$ ($1.40).

---

## 6. Bot 4 (Futures): H4 Trend Sniper (Donchian 55 + EMA 50/200 - Turtle)

Chiến lược săn sóng lớn dài hạn dựa trên hệ thống giao dịch huyền thoại Turtle Trading (Rùa Biển Richard Dennis) trên khung nến H4.

* Khung thời gian: 4 giờ (H4).
* Đòn bẩy: 5x.
* Rủi ro mỗi lệnh: Tái đầu tư lãi kép 2% vốn hiện tại (`0.02 * Equity`, khởi điểm $2.00 / lệnh với vốn $100).
* Tần suất: Tín hiệu thường ít hơn các bot M15; số lệnh thực tế phụ thuộc dữ liệu thị trường, không phải mức cố định 1–3 lệnh/tuần.
* Danh mục theo dõi (5 coin): `BTCUSDT`, `ETHUSDT`, `SOLUSDT`, `BNBUSDT`, `PAXGUSDT`.

### 6.1. Tín hiệu Vào lệnh
* LONG:
  * Giá đóng cửa nến H4 vượt đỉnh 55 nến H4 trước đó (tương đương đỉnh ~9 ngày).
  * Xác nhận xu hướng vĩ mô: $EMA 50$ xấp xỉ hoặc lớn hơn $EMA 200$ trên khung H4 (code cho phép sai lệch tối đa khoảng 0.2%).
* SHORT:
  * Giá đóng cửa nến H4 thủng đáy 55 nến H4 trước đó.
  * Xác nhận xu hướng vĩ mô: $EMA 50$ xấp xỉ hoặc nhỏ hơn $EMA 200$ trên khung H4 (code cho phép sai lệch tối đa khoảng 0.2%).

### 6.2. Quản trị Rủi ro & Thoát lệnh Chuẩn Turtle
* Stop Loss khởi đầu: $1.8 \times ATR(14)$ khung H4 (đủ rộng để hấp thụ rung lắc).
* Cơ chế Thoát lệnh (Donchian 20 Trailing Exit): Không dùng trần chốt lời cố định hẹp.
  * Vị thế LONG: Thoát lệnh khi nến H4 đóng cửa thủng đáy 20 nến H4 gần nhất.
  * Vị thế SHORT: Thoát lệnh khi nến H4 đóng cửa vượt đỉnh 20 nến H4 gần nhất.
* Trần bảo vệ khẩn cấp: 8.0R (đảm bảo không bị tuột mất siêu sóng).
* Không áp dụng kéo dời hòa vốn sớm 1.4R để vị thế có không gian thở theo sóng lớn H4.

---

## 7. Bot 5 (Futures): TTM Squeeze Breakout (Bollinger + Keltner Lò Xo)

Chiến lược kinh điển của huyền thoại John Carter, bắt trọn các pha tích lũy nén biên độ (Volatility Compression) trước khi bung nổ cực mạnh (Volatility Expansion).

* Khung thời gian: 15 phút (M15).
* Đòn bẩy: 5x.
* Rủi ro mỗi lệnh: Tái đầu tư lãi kép 2% vốn hiện tại (`0.02 * Equity`, khởi điểm $2.00 / lệnh với vốn $100).
* Danh mục theo dõi (5 coin an toàn): `BTCUSDT`, `ETHUSDT`, `SOLUSDT`, `BNBUSDT`, `PAXGUSDT`.

### 7.1. Cơ chế Hoạt động (Hai Giai đoạn Siết Chặt)
1. Giai đoạn 1 — Lò xo bị nén chặt (The Squeeze On):
   * Dải Bollinger Bands $(20, 2)$ co thắt lại và nằm gọn hoàn toàn bên trong dải Keltner Channel $(20, 1.5 \times ATR)$.
   * Thời gian nén: Phải tích lũy tối thiểu 6 cây nến M15 liên tiếp trong trạng thái nén.
   * Bộ lọc biến động: Chỉ báo $ADX(14) \le 22$ (xác nhận thị trường kiệt quệ dao động trước khi bùng nổ).
2. Giai đoạn 2 — Lò xo bung nổ (The Squeeze Fires):
   * Dải Bollinger Bands bung mở ra ngoài Keltner Channel sau ít nhất 6 nến nén.
   * LONG: Nến xanh đóng vượt dải trên Keltner Channel kèm xung lực $Momentum > 0$.
   * SHORT: Nến đỏ đóng thủng dải dưới Keltner Channel kèm xung lực $Momentum < 0$.

### 7.2. Quản trị Rủi ro & Mục tiêu
* Stop Loss: $1.5 \times ATR(14)$.
* Take Profit: Tỷ lệ R:R = 1:2.5 ($2.50 / lệnh).
* Breakeven: Tự động khóa hòa vốn khi giá đi được $1.4R$.

---

## 8. Bot 6 (Futures): H4 Trend Breakout (Donchian 40 + Chandelier Trailing & Lãi kép 2%)

Chiến lược săn siêu sóng xu hướng dài hạn kết hợp giữa Donchian Breakout, bộ lọc xu hướng vĩ mô EMA200, đo độ mạnh xu hướng ADX(14) và cơ chế Chandelier Trailing Stop bám trọn con sóng lớn, tích hợp quản trị vốn tái đầu tư lãi kép 2% vốn.

* Khung thời gian: Nến 4 giờ (H4).
* Đòn bẩy: 3x (Tối đa 3x Notional / Vốn, Isolated).
* Rủi ro mỗi lệnh: Tái đầu tư lãi kép 2% tổng tài sản hiện tại (`0.02 * Equity`).
* Danh mục theo dõi: `BTCUSDT`, `ETHUSDT`.

### 8.1. Điều kiện Mở vị thế
Tính tín hiệu trên nến H4 đã đóng:
* LONG:
  * Giá đóng cửa trên EMA200: $Close > EMA(200)$ (xu hướng vĩ mô tăng).
  * Phá đỉnh Donchian 40: $Close > HighestHigh(40)$ của 40 nến H4 trước đó (~6.7 ngày).
  * Bộ lọc xung lực ADX: $ADX(14) > 20$ (xác nhận thị trường có xu hướng, loại bỏ bẫy phá vỡ giả trong sideway).
* SHORT:
  * $Close < EMA(200)$
  * $Close < LowestLow(40)$
  * $ADX(14) > 20$
* Giới hạn: Mỗi coin chỉ mở tối đa 1 vị thế tại một thời điểm.

### 8.2. Thoát lệnh & Bám sóng (Chandelier Trailing Exit)
* Stop Loss ban đầu: Đặt tại $Entry - 2.5 \times ATR(14)$ (đối với Long) hoặc $Entry + 2.5 \times ATR(14)$ (đối với Short).
* Bỏ qua tín hiệu nếu $StopLoss_{\%} < 0.8\%$ (để tránh phí sàn chiếm tỷ lệ lớn của 1R).
* Chandelier Trailing: Liên tục dời Stop Loss theo giá đóng cửa cao nhất kể từ lúc vào lệnh:
  * $Stop_{\text{mới}} = \max(Stop_{\text{cũ}}, HighestClose - 3.0 \times ATR(14))$. Stop chỉ kéo lên theo chiều có lợi, tuyệt đối không bao giờ hạ xuống.
  * Với Short: $Stop_{\text{mới}} = \min(Stop_{\text{cũ}}, LowestClose + 3.0 \times ATR(14))$.
* Không đặt Take Profit cố định: Để lợi nhuận chạy tự do đón trọn các đợt sóng bùng nổ 10R - 20R.

### 8.3. Định cỡ Vị thế Lãi kép (Compounding Risk Sizing)
* $Risk_{\text{USD}} = 2\% \times Equity$ (tự động phình to khi có lãi và co nhỏ lại khi drawdown).
* $Stop_{\%} = (2.5 \times ATR) / Entry$.
* $Notional = \min(Risk_{\text{USD}} / Stop_{\%}, 3.0 \times Equity)$.

---

## 9. Hệ thống Quản trị Rủi ro Danh mục & Phanh dừng Khẩn cấp

Tất cả các bot trên hệ thống đều tuân thủ các quy tắc bảo vệ vốn định lượng:

1. Định cỡ Vị thế Chuẩn theo Rủi ro (Pure Risk-Based Sizing):
   * Không dùng Margin cố định. Kích thước vị thế Notional = (2% * Equity) / (Khoảng cách SL %).
   * Giữ lại một khoản dự phòng Free Margin tối thiểu $3.00, mỗi bot có thể mở tối đa 5 vị thế độc lập.
   * Đảm bảo nếu chạm SL thì tài khoản chỉ mất đúng 2% vốn hiện tại (~$2.00 với vốn $100). Khi chạm TP 2R ăn trọn vẹn $4.00 (hoặc 4% vốn), TP 2.5R ăn $5.00.
2. Vận hành Độc lập Từng Bot:
   * Toàn bộ 6 bot Futures hoạt động hoàn toàn độc lập, không bị khóa chéo hay giới hạn 2 vị thế cùng chiều trên toàn hệ thống.
3. Cơ chế Cooldown 60 phút:
   * Sau khi một coin dính Stop Loss, bot lập tức kích hoạt Cooldown 60 phút (1 tiếng - tương đương 4 cây nến 15m) để cách ly coin đó, cho thị trường thời gian định hình xu hướng nến H1 và chống bẫy quét râu kép / cưa chân bàn.
   * Cơ chế Cooldown được kiểm tra kết hợp giữa RAM và Database (bảng `paper_orders`), đảm bảo ngay cả khi server reboot thì bot vẫn bảo toàn mốc thời gian đếm ngược.
4. Phanh Ngắt Mạch Tự động (Circuit Breaker):
   * Nếu tài khoản của bất kỳ bot nào chạm ngưỡng sụt giảm vốn Max Drawdown $\ge 15\%$, hệ thống sẽ lập tức kích hoạt chế độ TẠM DỪNG MỞ LỆNH đối với bot đó để bảo toàn vốn và chờ rà soát.
5. Cơ chế Kéo dời Hòa vốn (Breakeven Trailing):
   * Khi vị thế có lãi vượt mức $1.4R$ ($1.40), hệ thống tự động dời Stop Loss về giá hòa vốn (+0.05% để bảo toàn phí sàn). Riêng Bot 4 (Turtle Trend) thả lỏng để bám sóng dài.
