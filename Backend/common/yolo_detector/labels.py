"""
Agricultural Disease & Pest Labels Dictionary
Reusable across projects (Greenhouse, Open Field, Hydroponics)
"""
import os
import json

DEFAULT_DISEASE_LABELS = {
    0: {
        "id": "late_blight",
        "name": "Bệnh Mốc Sương / Sương Mai (Late Blight)",
        "scientificName": "Phytophthora infestans",
        "crop": "Cà chua / Khoai tây",
        "pathogenType": "Nấm mốc nước (Oomycete)",
        "severity": "critical",
        "keySymptoms": [
            "Vết bệnh úng nước màu nâu đen ở mép hoặc chóp lá",
            "Mặt dưới lá xuất hiện lớp mốc trắng mỏng khi ẩm độ cao",
            "Vết thâm đen cứng trên thân và thối quả"
        ],
        "treatment": {
            "organic": "Cắt tỉa ngay cành lá chớm bệnh đem tiêu hủy. Phun dung dịch Nano Đồng hoặc tinh dầu Neem sinh học 0.3%.",
            "chemical": "Phun luân phiên hoạt chất Metalaxyl-M (Ridomil Gold) hoặc Mancozeb khi thời tiết sương mù kéo dài."
        },
        "greenhouseActions": "Bật quạt đối lưu, hạ ẩm độ nhà kính xuống dưới 75%, tạm dừng phun sương."
    },
    1: {
        "id": "early_blight",
        "name": "Bệnh Đốm Vòng (Early Blight)",
        "scientificName": "Alternaria solani",
        "crop": "Cà chua / Cà tím / Khoai tây",
        "pathogenType": "Nấm (Fungal)",
        "severity": "warning",
        "keySymptoms": [
            "Đốm tròn hoặc bầu dục có các vòng tròn đồng tâm",
            "Lá già phía gốc bị hại trước rồi lan dần lên trên",
            "Lá bị bệnh chuyển vàng và rụng sớm"
        ],
        "treatment": {
            "organic": "Tỉa sạch lá già gốc, phun chế phẩm sinh học Trichoderma định kỳ 7 ngày/lần.",
            "chemical": "Phun Difenoconazole hoặc Azoxystrobin liều lượng nhẹ theo hướng dẫn."
        },
        "greenhouseActions": "Tăng khoảng cách giữa các chậu cây, tưới nhỏ giọt sát gốc tránh bắn đất lên lá."
    },
    2: {
        "id": "powdery_mildew",
        "name": "Bệnh Phấn Trắng (Powdery Mildew)",
        "scientificName": "Erysiphe / Podosphaera",
        "crop": "Dưa leo / Ớt chuông / Dâu tây / Cà chua",
        "pathogenType": "Nấm (Fungal)",
        "severity": "warning",
        "keySymptoms": [
            "Lớp phấn màu trắng xám như rắc bột bám trên mặt lá",
            "Lá khô giòn, mép lá cong queo và vàng úa",
            "Quang hợp suy giảm rõ rệt làm quả nhỏ, còi cọc"
        ],
        "treatment": {
            "organic": "Pha 5g baking soda + 2ml dầu ăn trong 1 lít nước xịt đều 2 mặt lá dưới nắng sáng; hoặc dùng sữa tươi pha nước (1:9).",
            "chemical": "Phun Hexaconazole (Anvil) hoặc Difenoconazole (Score) vào lúc trời râm mát."
        },
        "greenhouseActions": "Mở lưới cắt nắng đón thêm ánh sáng, dọn dẹp cỏ dại và lá già thông thoáng luống."
    },
    3: {
        "id": "spider_mites",
        "name": "Nhện Đỏ Hại Cây (Two-Spotted Spider Mite)",
        "scientificName": "Tetranychus urticae",
        "crop": "Dâu tây / Cà chua / Hoa hồng / Ớt chuông",
        "pathogenType": "Côn trùng hại (Arachnida)",
        "severity": "warning",
        "keySymptoms": [
            "Mặt trên lá lấm tấm chấm vàng bạc li ti",
            "Mặt dưới có màng tơ mỏng và các chấm đỏ li ti bò chuyển động",
            "Mật độ cao khiến lá bạc trắng và rụng hàng loạt"
        ],
        "treatment": {
            "organic": "Phun dầu khoáng sinh học SK Enspray 99EC hoặc dầu Neem nguyên chất ép lạnh nồng độ 0.3%.",
            "chemical": "Sử dụng chế phẩm sinh học Abamectin 1.8EC hoặc Fenpyroximate, luân phiên gốc thuốc."
        },
        "greenhouseActions": "Tăng cường độ ẩm không khí lên 65-75% để ngăn chặn nhện đỏ sinh sản nhanh (nhện đỏ rất sợ ẩm)."
    },
    4: {
        "id": "thrips",
        "name": "Bọ Trĩ Hại Cây (Thrips)",
        "scientificName": "Frankliniella occidentalis",
        "crop": "Ớt / Cà chua / Dưa lưới / Dâu tây",
        "pathogenType": "Côn trùng chích hút",
        "severity": "warning",
        "keySymptoms": [
            "Lá non quăn queo, mép lá ngửa lên như lòng thuyền",
            "Mặt dưới lá có ánh bạc, gân lá nổi gồ ghề",
            "Đọt non còi cọc, hoa rụng hoặc quả bị sần sùi sẹo bạc"
        ],
        "treatment": {
            "organic": "Treo bẫy dính màu vàng/xanh dương cách ngọn cây 10-20cm. Phun dung dịch tỏi ớt gừng lên men kết hợp dầu neem.",
            "chemical": "Sử dụng Spinosad (Radiant 60SC) gốc sinh học hoặc Emamectin benzoate vào lúc sáng sớm."
        },
        "greenhouseActions": "Kiểm tra lưới chắn côn trùng nhà kính, vệ sinh khu vực xung quanh cửa ra vào."
    },
    5: {
        "id": "whitefly",
        "name": "Bọ Phấn Trắng (Whitefly)",
        "scientificName": "Bemisia tabaci",
        "crop": "Cà chua / Ớt / Bắp cải / Xà lách",
        "pathogenType": "Côn trùng chích hút",
        "severity": "warning",
        "keySymptoms": [
            "Khi rung cây thấy hàng loạt côn trùng nhỏ màu trắng bay túa ra",
            "Mặt dưới lá bám đầy trứng và ấu trùng tiết dịch dính",
            "Nấm muội đen bám đầy mặt trên của các lá phía dưới"
        ],
        "treatment": {
            "organic": "Treo bẫy dính màu vàng xung quanh luống trồng. Xịt xà phòng sinh học dầu dừa hoặc dầu khoáng hòa tan.",
            "chemical": "Phun Pymetrozine (Chess) hoặc Spirotetramat (Movento) để diệt cả ấu trùng và con trưởng thành."
        },
        "greenhouseActions": "Lắp quạt thổi luồng tại cửa vào nhà kính ngăn côn trùng bay theo người vào bên trong."
    },
    6: {
        "id": "bacterial_soft_rot",
        "name": "Bệnh Thối Nhũn Vi Khuẩn (Bacterial Soft Rot)",
        "scientificName": "Pectobacterium carotovorum",
        "crop": "Bắp cải / Xà lách / Cải thìa / Cần tây",
        "pathogenType": "Vi khuẩn (Bacteria)",
        "severity": "critical",
        "keySymptoms": [
            "Mô lá và bẹ gốc úng nước, nhũn nát",
            "Vết bệnh có mùi hôi tanh nồng nặc đặc trưng",
            "Cây đổ rạp và thối hoàn toàn chỉ sau 24-48 giờ"
        ],
        "treatment": {
            "organic": "Nhổ bỏ ngay cây bệnh cho vào túi kín đem đốt, rắc vôi bột khử trùng hố gốc trồng. Ngưng tưới nước 1-2 ngày.",
            "chemical": "Tưới phòng ngừa các cây xung quanh bằng Kasugamycin (Kasumin) hoặc Streptomycin sinh học."
        },
        "greenhouseActions": "Giảm độ ẩm, chuyển tưới sang nhỏ giọt gốc, tuyệt đối không tưới phun mưa lúc chiều tối."
    },
    7: {
        "id": "healthy",
        "name": "Cây Trồng Khỏe Mạnh (Healthy Plant)",
        "scientificName": "N/A",
        "crop": "Tất cả cây trồng",
        "pathogenType": "Bình thường",
        "severity": "normal",
        "keySymptoms": [
            "Tán lá xanh tươi, bóng mượt đồng đều",
            "Không có vết đốm hoại tử, không có dấu vết chích hút",
            "Mầm non phát triển khỏe khoắn, rễ trắng khỏe"
        ],
        "treatment": {
            "organic": "Duy trì chế độ tưới tiêu và dinh dưỡng hữu cơ định kỳ theo quy trình VietGAP.",
            "chemical": "Không cần sử dụng thuốc bảo vệ thực vật."
        },
        "greenhouseActions": "Duy trì nhiệt độ và độ ẩm lý tưởng trong ngưỡng canh tác tiêu chuẩn."
    },
    8: {
        "id": "insect_damage",
        "name": "Tổn Thương Do Bọ Cắn / Lỗ Thủng Lá",
        "scientificName": "Phyllotreta / Spodoptera",
        "crop": "Rau cải / Dưa leo / Bầu bí / Cà chua",
        "pathogenType": "Côn trùng cắn phá (Insect Damage)",
        "severity": "warning",
        "keySymptoms": [
            "Lỗ thủng tròn hoặc méo mó trên phiến lá",
            "Mép lá bị gặm khuyết nham nhở",
            "Gân lá trơ trụi do sâu bọ cắn phá biểu bì"
        ],
        "treatment": {
            "organic": "Treo bẫy dính màu vàng xung quanh luống. Phun chế phẩm sinh học vi khuẩn BT (Bacillus thuringiensis) hoặc dầu Neem.",
            "chemical": "Sử dụng thuốc trừ sâu sinh học Abamectin hoặc Emamectin benzoate liều lượng nhẹ."
        },
        "greenhouseActions": "Kiểm tra lưới chắn côn trùng vách thông gió nhà kính, trám kín các khe hở."
    },
    9: {
        "id": "leaf_spot",
        "name": "Bệnh Đốm Lá / Hoại Tử (Leaf Spot)",
        "scientificName": "Septoria / Cercospora",
        "crop": "Cà chua / Ớt / Dưa leo / Xà lách",
        "pathogenType": "Nấm (Fungal)",
        "severity": "critical",
        "keySymptoms": [
            "Đốm hoại tử màu nâu sẫm hoặc xám đen có viền vàng",
            "Các đốm liên kết lại làm lá cháy rụi từng mảng",
            "Bào tử nấm phát tán mạnh khi lá bị ướt lâu"
        ],
        "treatment": {
            "organic": "Tỉa bỏ các lá bị đốm nặng đem tiêu hủy. Phun dung dịch Booc-đô 1% hoặc nano bạc đồng phòng vệ.",
            "chemical": "Phun luân phiên Mancozeb hoặc Difenoconazole vào sáng sớm lúc trời ráo gió."
        },
        "greenhouseActions": "Chuyển tưới nhỏ giọt tránh tưới ướt tán lá lúc chiều tối, tăng cường quạt đối lưu."
    },
    10: {
        "id": "chlorosis",
        "name": "Vàng Lá / Khảm (Chlorosis / Mosaic)",
        "scientificName": "Cucumber Mosaic Virus / Chlorosis",
        "crop": "Dưa leo / Cà chua / Dưa lưới",
        "pathogenType": "Virus / Rối loạn dinh dưỡng",
        "severity": "warning",
        "keySymptoms": [
            "Lá loang lổ các mảng vàng xanh xen kẽ (dạng khảm)",
            "Lá gồ ghề nhăn nheo, phiến lá hẹp lại",
            "Cây còi cọc, chồi ngọn chậm phát triển"
        ],
        "treatment": {
            "organic": "Nhổ bỏ cây nhiễm virus nặng tránh bọ trĩ/rệp chích hút lây lan sang cây khác. Bổ sung vi lượng Magie, Sắt qua lá.",
            "chemical": "Phun trừ triệt để bọ phấn trắng và rệp muội (vật trung gian truyền bệnh) bằng chế phẩm sinh học."
        },
        "greenhouseActions": "Khử trùng kéo và dụng cụ tỉa chồi sau mỗi lần sử dụng."
    },
    11: {
        "id": "root_rot",
        "name": "Bệnh Thối Rễ / Lở Cổ Rễ (Root Rot / Damping-Off)",
        "scientificName": "Pythium / Phytophthora / Fusarium / Rhizoctonia",
        "crop": "Tất cả cây trồng (Cà chua, Dưa leo, Rau ăn lá, Dâu tây...)",
        "pathogenType": "Nấm đất & Nấm mốc nước (Soil-borne Fungi & Oomycetes)",
        "severity": "critical",
        "keySymptoms": [
            "Hệ rễ chuyển sang màu nâu sẫm hoặc đen, nhớt úng nước, có mùi chua thối",
            "Vỏ rễ dễ dàng tuột khỏi lõi rễ khi kéo nhẹ (tuột vỏ rễ)",
            "Cổ rễ sát mặt đất bị teo tóp, thâm nâu, cây héo rũ ban ngày dù đất/giá thể vẫn ướt",
            "Chóp rễ non bị thối cụt, không phát triển được rễ tơ trắng"
        ],
        "treatment": {
            "organic": "🌱 Ngừng tưới nước ngay lập tức để ráo giá thể. Tưới nấm đối kháng Trichoderma harzianum hoặc vi khuẩn Bacillus subtilis xung quanh vùng rễ.",
            "chemical": "💊 Tưới gốc luân phiên Fosetyl-Aluminium (Aliette 800WG), Metalaxyl-M (Ridomil Gold) hoặc Hymexazol để chặn đứng nấm thối rễ."
        },
        "greenhouseActions": "🪴 Khơi thông lỗ thoát nước đáy chậu/bầu ươm, kiểm tra lại chu kỳ tưới nhỏ giọt tránh ngập úng bí khí, giảm lượng nước tưới 40-50%."
    },
    12: {
        "id": "white_rust",
        "name": "Bệnh Rỉ Trắng (White Rust / White Blister)",
        "scientificName": "Albugo candida / Albugo ipomoeae-aquaticae",
        "crop": "Rau muống / Cải ngọt / Cải bẹ / Bắp cải / Củ cải / Họ thập tự",
        "pathogenType": "Nấm mốc nước (Oomycete)",
        "severity": "warning",
        "keySymptoms": [
            "Mụn sần gồ ghề màu trắng đục, trắng kem hoặc vàng nhạt nổi trên bề mặt phiến lá (thường ở mặt dưới lá)",
            "Mô lá xung quanh giữ nguyên cấu trúc, khô ráo, KHÔNG bị phân hủy, thối ướt hay chảy dịch",
            "Vết bệnh vỡ ra giải phóng lớp bột phấn màu trắng (bào tử nấm Albugo)"
        ],
        "treatment": {
            "organic": "🌱 Ngắt bỏ và tiêu hủy các lá có mụn sần trắng. Giảm mật độ gieo trồng tạo độ thông thoáng. Phun phòng chế phẩm sinh học Bacillus subtilis hoặc dầu Neem 0.3%.",
            "chemical": "💊 Phun luân phiên hoạt chất Metalaxyl-M (Ridomil Gold 68WG), Mancozeb hoặc Cymoxanil khi phát hiện mụn rỉ trắng mới hình thành."
        },
        "greenhouseActions": "🌬️ Hạ độ ẩm dưới 75%, tăng thông gió và đối lưu không khí, tuyệt đối không tưới phun mưa lên tán lá vào chiều tối để tránh đọng ẩm kéo dài."
    },
    13: {
        "id": "white_leaf_spot",
        "name": "Bệnh Đốm Trắng Hại Lá (White Leaf Spot)",
        "scientificName": "Pseudocercosporella capsellae / Neocercospora",
        "crop": "Rau cải / Xà lách / Đậu / Cà chua",
        "pathogenType": "Nấm (Fungal)",
        "severity": "warning",
        "keySymptoms": [
            "Đốm tròn hoặc góc cạnh màu trắng xám, tâm trắng bạc khô viền nâu nhạt",
            "Mô lá bị khô giòn, có thể thủng lỗ ở giữa tâm đốm (dạng mắt cua)",
            "Không nhũn ướt, không có mùi thối vi khuẩn"
        ],
        "treatment": {
            "organic": "🌱 Vệ sinh tàn dư cây bệnh, bón phân cân đối N-P-K, bổ sung nấm đối kháng Trichoderma.",
            "chemical": "💊 Phun hoạt chất Difenoconazole, Chlorothalonil hoặc Azoxystrobin."
        },
        "greenhouseActions": "💧 Chuyển tưới sát gốc hoặc tưới nhỏ giọt, giữ tán lá khô ráo thông thoáng."
    },
    14: {
        "id": "blossom_end_rot",
        "name": "Bệnh Thối Đáy Quả Cà Chua (Blossom End Rot - Thiếu Canxi)",
        "scientificName": "Physiological Disorder (Calcium deficiency)",
        "crop": "Cà chua / Ớt chuông / Cà tím",
        "pathogenType": "Rối loạn sinh lý (Thiếu Canxi)",
        "severity": "warning",
        "keySymptoms": [
            "Chóp đáy hoặc hông quả bị úng nước màu nâu, sau đó khô lõm sâu thành mảng da màu đen cứng khô",
            "Mô quả bị hoại tử trũng lõm, da quả khô sáp, không thối nhũn ướt",
            "Thường xuất hiện khi quả đang lớn nhanh trong điều kiện khô hạn hoặc thiếu Canxi"
        ],
        "treatment": {
            "organic": "🌱 Phun bổ sung phân bón lá Canxi-Bo định kỳ 5-7 ngày/lần. Duy trì độ ẩm giá thể đều đặn, không để khô hạn kéo dài rồi tưới đẫm đột ngột.",
            "chemical": "💊 Bón bổ sung Canxi Nitrat (Ca(NO3)2) qua hệ thống tưới nhỏ giọt; giữ cân bằng tỷ lệ K/Ca và Mg/Ca trong dung dịch dinh dưỡng."
        },
        "greenhouseActions": "💧 Ổn định chế độ tưới nhỏ giọt, tránh dao động độ ẩm giá thể quá lớn khiến rễ không hút được Canxi vận chuyển lên quả non."
    },
    15: {
        "id": "anthracnose_fruit",
        "name": "Bệnh Thán Thư Quả / Thối Quả (Anthracnose Fruit Rot)",
        "scientificName": "Colletotrichum coccodes / Colletotrichum gloeosporioides",
        "crop": "Cà chua / Ớt chuông / Dưa leo / Cà tím",
        "pathogenType": "Nấm (Fungal)",
        "severity": "critical",
        "keySymptoms": [
            "Vết đốm trũng tròn hoặc bầu dục úng nước màu nâu đen",
            "Vết bệnh lõm sâu lan rộng, bên trên có thể xuất hiện các vòng tròn đồng tâm",
            "Quả bị thối mềm và rụng sớm"
        ],
        "treatment": {
            "organic": "🌱 Thu gom tiêu hủy quả bệnh, phun Nano Đồng hoặc tinh dầu thảo mộc định kỳ.",
            "chemical": "💊 Phun thuốc đặc trị Azoxystrobin, Difenoconazole hoặc Mancozeb theo liều lượng hướng dẫn."
        },
        "greenhouseActions": "🌬️ Giảm độ ẩm nhà kính, khử trùng dụng cụ thu hái và giá thể."
    },
    16: {
        "id": "fruit_borer",
        "name": "Sâu Đục Quả Cà Chua (Tomato Fruit Borer - Sâu Đục Lỗ Thủng)",
        "scientificName": "Helicoverpa armigera",
        "crop": "Cà chua / Ớt / Cà tím / Bắp ngô",
        "pathogenType": "Côn trùng gây hại (Ấu trùng sâu đục quả)",
        "severity": "critical",
        "keySymptoms": [
            "Quả xuất hiện các lỗ thủng tròn hoặc méo mó đục sâu vào bên trong khoang quả",
            "Vết cắn thủng vỏ quả, xung quanh miệng lỗ có phân sâu nâu đen đùn ra",
            "Sâu non cắn rỗng mô quả làm quả bị thối úng, biến dạng và rụng non"
        ],
        "treatment": {
            "organic": "🌱 Thu gom và tiêu hủy ngay các quả bị sâu đục lỗ để diệt sâu non bên trong. Phun chế phẩm sinh học vi khuẩn Bacillus thuringiensis (Bt) hoặc nấm ký sinh Beauveria bassiana (nấm trắng) khi sâu mới nở.",
            "chemical": "💊 Phun thuốc trừ sâu sinh học thế hệ mới: Spinetoram (Radiant 60SC), Emamectin benzoate (Proclaim 1.9EC) hoặc Chlorantraniliprole (Prevathon 5SC) lúc chiều mát."
        },
        "greenhouseActions": "🪤 Treo bẫy Pheromone hoặc bẫy bả chua ngọt bắt bướm trưởng thành. Kiểm tra và vá kín màng lưới ngăn côn trùng quanh nhà kính."
    },
    17: {
        "id": "nut_qua",
        "name": "Bệnh Nứt Quả Cà Chua (Fruit Cracking)",
        "scientificName": "Physiological Disorder (Fruit Cracking)",
        "crop": "Cà chua / Dưa hấu",
        "pathogenType": "Rối loạn sinh lý (Mất cân bằng nước & nhiệt độ)",
        "severity": "warning",
        "keySymptoms": [
            "Vỏ quả bị nứt toác theo hình phóng xạ từ cuống hoặc nứt vòng tròn quanh vai quả",
            "Vết nứt làm lộ phần thịt quả bên trong, tạo điều kiện cho nấm mốc xâm nhập"
        ],
        "treatment": {
            "organic": "Duy trì độ ẩm giá thể đều đặn, phủ bạt luống giữ ẩm, tránh để cây quá khô rồi tưới dồn dập lượng nước lớn.",
            "chemical": "Phun bổ sung phân bón lá giàu Canxi-Bo định kỳ để tăng cường độ đàn hồi cho màng tế bào vỏ quả."
        },
        "greenhouseActions": "Điều hòa nhiệt độ và độ ẩm nhà màng, che lưới cắt nắng giảm bức xạ nhiệt buổi trưa gay gắt."
    },
    18: {
        "id": "moc_qua",
        "name": "Bệnh Mốc Nấm Quả / Mốc Xám (Gray Mold - Botrytis cinerea)",
        "scientificName": "Botrytis cinerea",
        "crop": "Cà chua / Dâu tây / Ớt chuông",
        "pathogenType": "Nấm (Fungal)",
        "severity": "critical",
        "keySymptoms": [
            "Quả bị thối mềm úng nước, trên bề mặt phủ lớp sợi nấm mốc màu xám xơ như lông chuột",
            "Vết bệnh bắt đầu từ cuống hoặc đài hoa bị héo úa rồi lan nhanh ra toàn bộ quả"
        ],
        "treatment": {
            "organic": "Ngắt bỏ ngay quả bị mốc cho vào túi kín tiêu hủy. Giảm độ ẩm nhà kính xuống dưới 75%.",
            "chemical": "Phun luân phiên hoạt chất Iprodione (Rovral 50WP), Boscalid (Cantus) hoặc Pyrimethanil."
        },
        "greenhouseActions": "Bật quạt thông gió đối lưu, ngưng tưới phun mưa lúc chiều muộn, giữ tán cây luôn khô ráo."
    },
    19: {
        "id": "moc_la",
        "name": "Bệnh Mốc Lá Cà Chua (Leaf Mold)",
        "scientificName": "Passalora fulva (Cladosporium fulvum)",
        "crop": "Cà chua",
        "pathogenType": "Nấm (Fungal)",
        "severity": "warning",
        "keySymptoms": [
            "Mặt trên lá xuất hiện các đốm màu vàng nhạt hoặc xanh vàng không có ranh giới rõ ràng",
            "Mặt dưới lá tương ứng phủ lớp mốc nhung mềm mịn màu xanh ôliu chuyển dần sang nâu sô-cô-la"
        ],
        "treatment": {
            "organic": "Tỉa bỏ các lá già phía gốc bị nhiễm mốc. Tăng cường thông gió nhà màng.",
            "chemical": "Phun thuốc gốc đồng hoặc hoạt chất Difenoconazole, Chlorothalonil khi bệnh chớm xuất hiện."
        },
        "greenhouseActions": "Hạ độ ẩm tương đối trong nhà kính xuống dưới 80%."
    }
}

# Roboflow Dataset Class Name Mapping (from dataset/tomato_fruit, dataset/tomato_leaves, dataset/potato)
ROBOFLOW_ALIAS_MAP = {
    "than_thu": 15,          # anthracnose_fruit
    "thoi_day_qua": 14,      # blossom_end_rot
    "nut_qua": 17,           # nut_qua
    "dom_vong": 1,           # early_blight
    "sau_duc_qua": 16,       # fruit_borer
    "khoe_manh": 7,          # healthy
    "moc_suong": 0,          # late_blight
    "moc_qua": 18,           # moc_qua (gray mold)
    "dom_la": 9,             # leaf_spot (septoria)
    "moc_la": 19,            # moc_la (leaf mold)
    "xoan_vang_la": 10,      # yellow_leaf_curl
    "dom_la_alternaria": 1,  # early_blight
    "dom_la_cercospora": 9   # leaf_spot
}


# Load comprehensive 48-class dataset metadata if available
DATASET_CLASSES_FILE = os.path.join(os.path.dirname(__file__), "dataset_classes.json")
ALL_DATASET_CLASSES = {}

if os.path.exists(DATASET_CLASSES_FILE):
    try:
        with open(DATASET_CLASSES_FILE, "r", encoding="utf-8") as f:
            ALL_DATASET_CLASSES = json.load(f)
    except Exception as e:
        pass


def get_disease_metadata(class_id_or_name):
    """
    Lookup disease metadata by class index, key, or label name (case-insensitive).
    Searches both the full 48-class dataset dictionary and DEFAULT_DISEASE_LABELS.
    Prioritizes verified dataset class definitions to prevent label collision.
    """
    keys = sorted(ALL_DATASET_CLASSES.keys()) if ALL_DATASET_CLASSES else []

    if isinstance(class_id_or_name, int):
        # 1. First check default labels (0 to 15) to preserve exact YOLO and detector mapping
        if class_id_or_name in DEFAULT_DISEASE_LABELS:
            return DEFAULT_DISEASE_LABELS[class_id_or_name]

        # 2. Check if class_id_or_name indexes into 48-class dataset
        if 0 <= class_id_or_name < len(keys):
            item = ALL_DATASET_CLASSES[keys[class_id_or_name]]
            return {
                "id": item["disease"],
                "key": item["key"],
                "name": item["disease_vi"],
                "scientificName": item.get("scientific_name", "N/A"),
                "crop": item.get("crop_vi", "Cây nông nghiệp"),
                "pathogenType": item.get("disease_type", "Chưa xác định"),
                "severity": "critical" if any(w in item["disease_vi"].lower() for w in ("thối", "sương mai", "khảm", "héo")) else "warning",
                "keySymptoms": [item["symptoms"]] if item.get("symptoms") else ["Vết bệnh đặc trưng trên mẫu cây"],
                "treatment": {
                    "organic": item.get("treatment_organic") or "Cắt tỉa phần mô bệnh, phun chế phẩm vi sinh bảo vệ tán cây.",
                    "chemical": item.get("treatment_chemical") or "Sử dụng hoạt chất phòng trừ chuyên dụng theo khuyến cáo VietGAP."
                },
                "greenhouseActions": item.get("prevention") or "Giữ vườn thông thoáng, kiểm soát ẩm độ và điều tiết tưới hợp lý."
            }

    query = str(class_id_or_name).lower().strip()

    # Search in Roboflow aliases
    if query in ROBOFLOW_ALIAS_MAP:
        mapped_target = ROBOFLOW_ALIAS_MAP[query]
        if isinstance(mapped_target, int) and mapped_target in DEFAULT_DISEASE_LABELS:
            return DEFAULT_DISEASE_LABELS[mapped_target]
        query = str(mapped_target).lower().strip()

    # Search in default labels
    if any(kw in query for kw in ["fruit_borer", "borer", "đục quả", "đục trái", "sâu đục", "thủng quả"]):
        return DEFAULT_DISEASE_LABELS[16]

    for item in DEFAULT_DISEASE_LABELS.values():
        if query == item["id"].lower() or query in item["name"].lower():
            return item

    # Search in full dataset classes
    for key, item in ALL_DATASET_CLASSES.items():
        if (
            query == key.lower()
            or query == item["disease"].lower()
            or query in item["disease_vi"].lower()
            or query in item.get("disease_en", "").lower()
            or query in item.get("scientific_name", "").lower()
        ):
            return {
                "id": item["disease"],
                "key": item["key"],
                "name": item["disease_vi"],
                "scientificName": item["scientific_name"],
                "crop": item["crop_vi"],
                "pathogenType": item["disease_type"],
                "severity": "critical" if any(w in item["disease_vi"].lower() for w in ("thối", "sương mai", "khảm", "héo")) else "warning",
                "keySymptoms": [item["symptoms"]] if item["symptoms"] else ["Vết bệnh đặc trưng trên mẫu cây"],
                "treatment": {
                    "organic": item.get("treatment_organic") or "Cắt tỉa phần mô bệnh, phun chế phẩm vi sinh bảo vệ tán cây.",
                    "chemical": item.get("treatment_chemical") or "Sử dụng hoạt chất phòng trừ chuyên dụng theo khuyến cáo VietGAP."
                },
                "greenhouseActions": item.get("prevention") or "Giữ vườn thông thoáng, kiểm soát ẩm độ và điều tiết tưới hợp lý."
            }

    # Fallback generic metadata
    return {
        "id": str(class_id_or_name),
        "name": f"Dấu hiệu bất thường ({class_id_or_name})",
        "scientificName": "N/A",
        "crop": "Cây trồng nhà kính",
        "pathogenType": "Chưa xác định",
        "severity": "warning",
        "keySymptoms": ["Phát hiện vùng tổn thương bất thường trên bề mặt cây trồng."],
        "treatment": {
            "organic": "Cách ly cây nghi nhiễm và theo dõi biểu hiện trong 24 giờ.",
            "chemical": "Tham vấn kỹ sư nông học trước khi sử dụng thuốc đặc trị."
        },
        "greenhouseActions": "Đảm bảo thông thoáng và giữ sạch bề mặt cây."
    }
