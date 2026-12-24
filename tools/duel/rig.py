"""Extra bones that keep armour plates rigid at the joints. The page turns them."""


def helper_bones(body):
    h = body.heads
    for side in 'lr':
        s = f'_{side}'
        body.add_bone('pauldron' + s, 'clavicle' + s, h['upperarm' + s], h['lowerarm' + s])
        body.add_bone('elbow' + s, 'upperarm' + s, h['lowerarm' + s], h['hand' + s])
        body.add_bone('knee' + s, 'thigh' + s, h['calf' + s], h['foot' + s])
        body.add_bone('tasset' + s, 'pelvis', h['thigh' + s], h['calf' + s])
