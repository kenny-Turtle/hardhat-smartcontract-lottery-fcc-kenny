const hre = require("hardhat")
const { network } = require("hardhat")
const {
    developmentChains,
    VERIFICATION_BLOCK_CONFIRMATIONS,
    networkConfig,
} = require("../helper-hardhat-config")

// 在外部调用 会找不到这个parseEther，暂时注释掉
// const FUND_AMOUNT = ethers.utils.parseEther("1") // 1 Ether, or 1e18 (10^18) Wei

module.exports = async ({ getNamedAccounts, deployments }) => {
    const { deploy, log } = deployments
    const { deployer } = await getNamedAccounts()
    let vrfCoordinatorV2Address, subscriptionId, vrfCoordinatorV2_5Mock

    const FUND_AMOUNT = ethers.utils.parseEther("1") // 1 Ether, or 1e18 (10^18) Wei
    let vrfCoordinatorV2_5MockContract
    if (developmentChains.includes(network.name)) {
        log("部署到本地")
        vrfCoordinatorV2_5MockContract = await deployments.get("VRFCoordinatorV2_5Mock")
        log(`VRFCoordinatorV2_5Mock 地址: ${vrfCoordinatorV2_5MockContract.address}`)
        vrfCoordinatorV2Address = vrfCoordinatorV2_5MockContract.address

        const signer = await hre.ethers.getSigner(deployer) // 用部署者账户作为签名器
        log(`部署者地址: ${signer.address}`)
        vrfCoordinatorV2_5MockContract = await hre.ethers.getContractAt(
            "VRFCoordinatorV2_5Mock",
            vrfCoordinatorV2Address,
            signer,
        )

        log(`vrfCoordinatorV2_5MockContract 地址: ${vrfCoordinatorV2_5MockContract.address}`)

        // Create a subscription
        const transactionResponse =
            await vrfCoordinatorV2_5MockContract.createSubscription()
        log(`创建订阅交易哈希: ${transactionResponse.hash}`)
        log(`等待 ${transactionResponse.wait(1)} 确认`)
        const transactionReceipt = await transactionResponse.wait(1)
        log(`创建订阅交易收据: ${transactionReceipt}`)
        log(`创建订阅交易收据事件: ${transactionReceipt.events}`)

        subscriptionId = transactionReceipt.events[0].args.subId
        // let currentSubId = await vrfCoordinatorV2_5MockContract.s_currentSubId()
        // subscriptionId = currentSubId - 1n // BigInt 减法，兼容 Ganache
        log(`订阅 ID: ${subscriptionId}`)

        // Fund the subscription
        await vrfCoordinatorV2_5MockContract.fundSubscription(
            subscriptionId,
            FUND_AMOUNT,
        )
    } else {
        log("部署到测试网 ,chainId:", network.config.chainId)
        // 部署到测试网
        vrfCoordinatorV2Address = networkConfig[network.config.chainId]["vrfCoordinatorV2"]
        subscriptionId = networkConfig[network.config.chainId]["subscriptionId"]
    }

    const waitBlockConfirmations = developmentChains.includes(network.name)
        ? 1
        : VERIFICATION_BLOCK_CONFIRMATIONS

    log("------------------------------------------------")
    const chainId = network.config.chainId
    log(`链 ID: ${chainId}`)

    log("部署合约前，打印参数:")
    log(`vrfCoordinatorV2Address: ${vrfCoordinatorV2Address}`)
    log(`subscriptionId: ${subscriptionId}`)
    log(`networkConfig[chainId]["gasLane"]: ${networkConfig[chainId]["gasLane"]}`)
    log(`networkConfig[chainId]["keepersUpdateInterval"]: ${networkConfig[chainId]["keepersUpdateInterval"]}`)
    log(`networkConfig[chainId]["entranceFee"]: ${networkConfig[chainId]["entranceFee"]}`)
    log(`networkConfig[chainId]["callbackGasLimit"]: ${networkConfig[chainId]["callbackGasLimit"]}`)


    const raffle = await deploy("Raffle", {
        from: deployer,
        log: true,
        args: [
            vrfCoordinatorV2Address,
            subscriptionId,
            networkConfig[chainId]["gasLane"],
            networkConfig[chainId]["keepersUpdateInterval"],
            networkConfig[chainId]["entranceFee"],
            networkConfig[chainId]["callbackGasLimit"],
        ],
        waitConfirmations: waitBlockConfirmations,
    })
    log(`Raffle deployed at ${raffle.address}`)

    // Ensure the Raffle contract is a valid consumer of the VRFCoordinatorV2_5Mock contract.
    if (developmentChains.includes(network.name)) {
        log("本地网络，添加Raffle合约为VRFCoordinatorV2_5Mock的消费者")
        log(`vrfCoordinatorV2_5MockContract 地址: ${vrfCoordinatorV2_5MockContract.address}`)
        await vrfCoordinatorV2_5MockContract.addConsumer(subscriptionId, raffle.address)
        // 验证余额
        const subscription=await vrfCoordinatorV2_5MockContract.getSubscription(subscriptionId);
        log(`订阅状态: 余额=${ethers.utils.formatEther(subscription.balance)} ETH, 消费者数量=${subscription.consumers.length}`)
    } else {
        log(`⚠️  测试网需手动操作：`)
        log(`1. 打开 Chainlink VRF UI: https://vrf.chain.link/sepolia/${subscriptionId}`)
        log(`2. 添加消费者地址: ${raffle.address}`)
        log(`3. 确保订阅有足够的 LINK 代币（用于支付 VRF 费用）`)
    }

    // verify the deployment .(but i get network issue, so. i'm not going to verify it)
    // if(!developmentChains.includes(network.name)){
    //     log("Verifying contract...")
    //     await verifyAuthorization(raffle.address, arguments)
    // }
    log("Enter lottery with command")
    const networkName = networkConfig[chainId]["name"]
    log(
        `Enter lottery with command: yarn hardhat run scripts/enter.js --network ${networkName}`,
    )
    log("------------------------------------------------")
}

module.exports.tags = ["all", "raffle"]
// module.exports.subscriptionId = subscriptionId
