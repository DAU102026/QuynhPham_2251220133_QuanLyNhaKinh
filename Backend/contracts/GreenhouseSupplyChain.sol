// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

/**
 * @title GreenhouseSupplyChain
 * @dev Hợp đồng thông minh lưu trữ và xác thực tính bất biến của nông sản nhà kính theo khóa batchCode
 */
contract GreenhouseSupplyChain {
    address public owner;

    enum BatchStatus { Harvested, Packaged, Shipped, Delivered }

    struct ProductBatch {
        string batchCode;        // Mã lô sản phẩm duy nhất (VD: BATCH-20261029-TOM-01)
        bytes32 dataHash;        // Mã băm SHA-256 của 10 trường Canonical JSON
        BatchStatus status;      // Trạng thái chuỗi cung ứng
        uint256 recordedTime;    // Thời điểm ghi lên chuỗi khối
        uint256 blockNumber;     // Số block khi ghi nhận
        address recorder;        // Địa chỉ ví Server Wallet thực thi
        bool exists;
    }

    mapping(string => ProductBatch) private batches;
    string[] public batchCodes;

    event BatchRegistered(
        string indexed batchCode,
        bytes32 dataHash,
        uint256 recordedTime,
        uint256 blockNumber,
        address recorder
    );

    event BatchStatusUpdated(
        string indexed batchCode,
        BatchStatus newStatus,
        uint256 updatedTime
    );

    modifier onlyOwner() {
        require(msg.sender == owner, "Chi Owner (Server Wallet) moi co quyen thuc thi");
        _;
    }

    constructor() {
        owner = msg.sender;
    }

    /**
     * @dev Đăng ký lô nông sản mới lên chuỗi khối (chỉ ghi 1 lần cho mỗi batchCode)
     */
    function registerBatch(
        string memory _batchCode,
        bytes32 _dataHash
    ) external onlyOwner {
        require(bytes(_batchCode).length > 0, "batchCode khong duoc rong");
        require(!batches[_batchCode].exists, "Lo hang nay da ton tai tren chuoi");

        batches[_batchCode] = ProductBatch({
            batchCode: _batchCode,
            dataHash: _dataHash,
            status: BatchStatus.Harvested,
            recordedTime: block.timestamp,
            blockNumber: block.number,
            recorder: msg.sender,
            exists: true
        });

        batchCodes.push(_batchCode);

        emit BatchRegistered(
            _batchCode,
            _dataHash,
            block.timestamp,
            block.number,
            msg.sender
        );
    }

    /**
     * @dev Cập nhật trạng thái chuỗi cung ứng (KHÔNG cho phép sửa hoặc ghi đè dataHash gốc)
     */
    function updateBatchStatus(
        string memory _batchCode,
        BatchStatus _newStatus
    ) external onlyOwner {
        require(batches[_batchCode].exists, "Khong tim thay lo hang");
        batches[_batchCode].status = _newStatus;
        emit BatchStatusUpdated(_batchCode, _newStatus, block.timestamp);
    }

    /**
     * @dev Xác minh tính toàn vẹn dữ liệu bằng cách đối chiếu currentHash với dataHash đã niêm phong
     */
    function verifyBatch(
        string memory _batchCode,
        bytes32 _currentHash
    ) external view returns (bool isValid, uint256 timestamp, uint256 blockNumber) {
        ProductBatch memory batch = batches[_batchCode];
        if (!batch.exists) {
            return (false, 0, 0);
        }
        return (batch.dataHash == _currentHash, batch.recordedTime, batch.blockNumber);
    }
}
